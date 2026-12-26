import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/DashboardShell";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useAuth, canEditAnyRecitation } from "@/lib/auth-context";
import { QuranProgressGrid, type RecitationLite } from "@/components/QuranProgressGrid";
import { JuzProbeGrid, type ProbeLite } from "@/components/JuzProbeGrid";
import { GRADE_LABELS, JUZ_30_SURAHS, pageToJuz, TOTAL_PAGES } from "@/lib/quran-data";
import { NAWAWI_HADITHS } from "@/lib/hadith-data";
import { toast } from "sonner";
import { ArrowRight, Pencil, Trash2, Layers, Info, Award, CalendarCheck, Plus, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { AttendanceCalendar } from "@/components/AttendanceCalendar";
import { readStudentOverview } from "@/lib/student-data";
import { singleFlight } from "@/lib/single-flight";


export const Route = createFileRoute("/dashboard/recite/$studentId")({
  head: () => ({
    meta: [
      { title: "إدارة تسميعات الطالب | مسجد الغفران" },
      { name: "description", content: "إدارة تسميعات الطالب وسبر الأجزاء والأحاديث والحضور وسجل النقاط." },
      { property: "og:title", content: "إدارة تسميعات الطالب | مسجد الغفران" },
      { property: "og:description", content: "إدارة تسميعات الطالب وسبر الأجزاء والأحاديث والحضور وسجل النقاط." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <DashboardShell>
      <RecitePage />
    </DashboardShell>
  ),
});

interface FullRecitation extends RecitationLite {
  teacher_id: string;
  grade: string | null;
  notes: string | null;
  recitation_date: string;
  academic_year: number;
  recitation_type?: string | null;
}


interface FullProbe extends ProbeLite {
  teacher_id?: string;
  grade: string | null;
  notes: string | null;
  probe_date: string;
  academic_year: number;
  recitation_type?: string | null;
}

interface StudentInfo {
  full_name: string;
  nickname: string | null;
  father_name: string | null;
  mother_name: string | null;
  father_phone: string | null;
  mother_phone: string | null;
  contact_phone: string | null;
  address: string | null;
  father_job: string | null;
  birth_year: number | null;
  grade_level: string | null;
  teacher_id: string | null;
}

const INFO_FIELDS: [keyof StudentInfo, string][] = [
  ["full_name", "اسم الطالب"], ["nickname", "كنية الطالب"],
  ["father_name", "اسم الأب"], ["mother_name", "اسم الأم"],
  ["grade_level", "المرحلة الدراسية"], ["birth_year", "عام الميلاد"],
  ["father_phone", "هاتف الأب"], ["mother_phone", "هاتف الأم"],
  ["contact_phone", "رقم التواصل (واتساب)"], ["father_job", "عمل الأب"],
  ["address", "العنوان"],
];
interface FullHadith {
  id: string;
  hadith_number: number;
  teacher_id: string;
  grade: string | null;
  notes: string | null;
  recitation_date: string;
  archived: boolean;
  recitation_type?: string | null;
}

function RecitePage() {
  const { studentId } = Route.useParams();
  const router = useRouter();
  const { user, roles } = useAuth();
  const canEditAll = canEditAnyRecitation(roles);
  const [activeTab, setActiveTab] = useState("recitations");
  const [activePointGroup, setActivePointGroup] = useState("recitation");
  useEffect(() => {
    const saved = sessionStorage.getItem(`recite:tab:${studentId}`);
    if (saved) setActiveTab(saved);
    const savedPointGroup = sessionStorage.getItem(`recite:points:${studentId}`);
    if (savedPointGroup) setActivePointGroup(savedPointGroup);
  }, [studentId]);
  function changeTab(v: string) {
    setActiveTab(v);
    if (v === "recitations") sessionStorage.removeItem(`recite:tab:${studentId}`);
    else sessionStorage.setItem(`recite:tab:${studentId}`, v);
  }
  function changePointGroup(value: string) {
    setActivePointGroup(value);
    sessionStorage.setItem(`recite:points:${studentId}`, value);
  }

  const [name, setName] = useState("");
  const [recs, setRecs] = useState<FullRecitation[]>([]);
  const [probes, setProbes] = useState<FullProbe[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [studentTeacherId, setStudentTeacherId] = useState<string | null>(null);
  const [hadiths, setHadiths] = useState<FullHadith[]>([]);
  const [hadithOpen, setHadithOpen] = useState(false);
  const [hadithNums, setHadithNums] = useState<number[]>([]);
  const [hadithGrade, setHadithGrade] = useState("excellent");
  const [hadithNotes, setHadithNotes] = useState("");
  const [hadithDate, setHadithDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [hadithType, setHadithType] = useState<"new" | "old">("new");

  // single recitation dialog
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FullRecitation | null>(null);
  const [kind, setKind] = useState<"page" | "surah">("page");
  const [pageNum, setPageNum] = useState<number | "">("");
  const [surahNum, setSurahNum] = useState<number | "">("");
  const [grade, setGrade] = useState<string>("excellent");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [recType, setRecType] = useState<"new" | "old">("new");


  // bulk add dialog
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTab, setBulkTab] = useState<"pages" | "surahs">("pages");
  const [fromPage, setFromPage] = useState<number | "">("");
  const [toPage, setToPage] = useState<number | "">("");
  const [selectedSurahs, setSelectedSurahs] = useState<Set<number>>(new Set());
  const [bulkGrade, setBulkGrade] = useState("excellent");
  const [bulkNotes, setBulkNotes] = useState("");
  const [bulkDate, setBulkDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [bulkType, setBulkType] = useState<"new" | "old">("new");

  const [saving, setSaving] = useState(false);

  // probe dialog
  const [probeOpen, setProbeOpen] = useState(false);
  const [editingProbe, setEditingProbe] = useState<FullProbe | null>(null);
  const [probeJuz, setProbeJuz] = useState<number | "">("");
  const [probeGrade, setProbeGrade] = useState("excellent");
  const [probeNotes, setProbeNotes] = useState("");
  const [probeDate, setProbeDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [probeType, setProbeType] = useState<"new" | "old">("new");

  // student info dialog
  const [infoOpen, setInfoOpen] = useState(false);
  const [info, setInfo] = useState<StudentInfo | null>(null);
  const [infoEdit, setInfoEdit] = useState<StudentInfo | null>(null);

  // probe/hadith points input
  const [probePoints, setProbePoints] = useState<number | "">("");

  // points state
  const [totalPoints, setTotalPoints] = useState<number>(0);
  const [pointEvents, setPointEvents] = useState<any[]>([]);
  const [manualPoints, setManualPoints] = useState<number | "">("");
  const [manualReason, setManualReason] = useState("");

  // attendance state
  const [attendance, setAttendance] = useState<any[]>([]);
  const [attStatus, setAttStatus] = useState<"present" | "late">("present");
  const [attDates, setAttDates] = useState<string[]>([]);


  async function load(deduplicate = false, isCurrent = () => true) {
    if (!user) return;
    setLoadError(false);
    try {
      const data = await readStudentOverview(studentId, user.id, deduplicate);
      if (!isCurrent()) return;
      const s = data.basic;
      setName(s ? `${s.full_name}${s.father_name ? ` ${s.father_name}` : ""}${s.nickname ? ` ${s.nickname}` : ""}` : "");
      setStudentTeacherId(s?.teacher_id ?? null);
      setRecs(data.recitations as FullRecitation[]);
      setProbes(data.probes as FullProbe[]);
      setHadiths(data.hadiths as FullHadith[]);
      setTotalPoints(data.total_points);
      setPointEvents(data.point_events as any[]);
      setAttendance((data.attendance ?? []) as any[]);
    } catch {
      if (isCurrent()) setLoadError(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
    setLoading(true);
    load(true, () => active);
    return () => { active = false; };
  }, [studentId, user?.id]);

  async function openInfo() {
    setInfoOpen(true);
    setInfoEdit(null);
    if (info) return;
    const { data } = await supabase.from("students").select("*").eq("id", studentId).maybeSingle();
    setInfo((data as StudentInfo) ?? null);
  }

  async function saveInfo() {
    if (!infoEdit) return;
    if (!infoEdit.full_name?.trim()) return toast.error("اسم الطالب مطلوب");
    const { teacher_id: _t, ...rest } = infoEdit;
    const { error } = await supabase.from("students").update(rest).eq("id", studentId);
    if (error) return toast.error("تعذر الحفظ: " + error.message);
    setInfo(infoEdit);
    setInfoEdit(null);
    toast.success("تم حفظ المعلومات");
  }

  async function deleteStudent() {
    if (!confirm(`سيتم حذف الطالب «${info?.full_name}» وجميع تسميعاته ونقاطه نهائياً. هل أنت متأكد؟`)) return;
    const { error } = await supabase.from("students").delete().eq("id", studentId);
    if (error) return toast.error("تعذر حذف الطالب");
    toast.success("تم حذف الطالب");
    setInfoOpen(false);
    router.history.back();
  }

  function openNew(prefill?: { kind: "page" | "surah"; page?: number; surah?: number }) {
    setEditing(null);
    setKind(prefill?.kind ?? "page");
    setPageNum(prefill?.page ?? "");
    setSurahNum(prefill?.surah ?? "");
    setGrade("excellent");
    setNotes("");
    setDate(new Date().toISOString().slice(0, 10));
    setRecType("new");
    setOpen(true);
  }
  function openEdit(r: FullRecitation) {
    setEditing(r);
    setKind(r.kind);
    setPageNum(r.page_number ?? "");
    setSurahNum(r.surah_number ?? "");
    setGrade(r.grade ?? "excellent");
    setNotes(r.notes ?? "");
    setDate(r.recitation_date);
    setRecType((r.recitation_type as "new" | "old") ?? "new");
    setOpen(true);
  }


  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (kind === "page" && !pageNum) return toast.error("اختر رقم الصفحة");
    if (kind === "surah" && !surahNum) return toast.error("اختر السورة");

    if (!editing) {
      const dup = recs.find(
        (r) => r.kind === kind &&
          (kind === "page" ? r.page_number === Number(pageNum) : r.surah_number === Number(surahNum)),
      );
      if (dup) {
        toast.warning(
          kind === "page"
            ? `الصفحة ${pageNum} مُسجَّلة مسبقاً — لا يمكن تكرارها.`
            : `هذه السورة مُسجَّلة مسبقاً — لا يمكن تكرارها.`,
        );
        setOpen(false);
        return;
      }
    }

    const payload: any = {
      student_id: studentId,
      teacher_id: user!.id,
      kind,
      page_number: kind === "page" ? Number(pageNum) : null,
      surah_number: kind === "surah" ? Number(surahNum) : null,
      from_ayah: null,
      to_ayah: null,
      grade,
      notes: notes || null,
      recitation_date: date,
      recitation_type: (canEditAll || canHalaqahHere) ? recType : "new",
    };

    if (editing) {
      const { error } = await supabase.from("recitations").update(payload).eq("id", editing.id);
      if (error) return toast.error(error.message);
      toast.success("تم التحديث");
    } else {
      const { error } = await supabase.from("recitations").insert(payload);
      if (error) return toast.error(error.message);
      toast.success("تم تسجيل التسميع");
    }
    setOpen(false);
    load();
  }

  function openBulk() {
    setBulkTab("pages");
    setFromPage("");
    setToPage("");
    setSelectedSurahs(new Set());
    setBulkGrade("excellent");
    setBulkNotes("");
    setBulkDate(new Date().toISOString().slice(0, 10));
    setBulkType("new");
    setBulkOpen(true);
  }


  function toggleSurah(n: number) {
    setSelectedSurahs((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }

  async function saveBulk(e: React.FormEvent) {
    e.preventDefault();
    const rows: any[] = [];
    const existingPages = new Set(recs.filter((r) => r.kind === "page").map((r) => r.page_number));
    const existingSurahs = new Set(recs.filter((r) => r.kind === "surah").map((r) => r.surah_number));
    const duplicates: string[] = [];

    if (bulkTab === "pages") {
      const f = Number(fromPage);
      const t = Number(toPage);
      if (!f || !t || f < 1 || t > TOTAL_PAGES || f > t) {
        return toast.error(`أدخل نطاق صفحات صحيح (1 - ${TOTAL_PAGES})`);
      }
      for (let p = f; p <= t; p++) {
        if (existingPages.has(p)) { duplicates.push(`صفحة ${p}`); continue; }
        rows.push({
          student_id: studentId, teacher_id: user!.id, kind: "page",
          page_number: p, surah_number: null, from_ayah: null, to_ayah: null,
          grade: bulkGrade, notes: bulkNotes || null, recitation_date: bulkDate,
          recitation_type: (canEditAll || canHalaqahHere) ? bulkType : "new",
        });
      }
    } else {
      if (selectedSurahs.size === 0) return toast.error("اختر سورة واحدة على الأقل");
      for (const n of selectedSurahs) {
        if (existingSurahs.has(n)) {
          const s = JUZ_30_SURAHS.find((x) => x.number === n);
          duplicates.push(`سورة ${s?.name ?? n}`);
          continue;
        }
        rows.push({
          student_id: studentId, teacher_id: user!.id, kind: "surah",
          page_number: null, surah_number: n, from_ayah: null, to_ayah: null,
          grade: bulkGrade, notes: bulkNotes || null, recitation_date: bulkDate,
          recitation_type: (canEditAll || canHalaqahHere) ? bulkType : "new",
        });

      }
    }

    if (duplicates.length > 0) {
      toast.warning(
        `تم تجاهل ${duplicates.length} تسميع مكرر: ${duplicates.slice(0, 5).join("، ")}${duplicates.length > 5 ? "..." : ""}`,
      );
    }
    if (rows.length === 0) {
      if (duplicates.length === 0) toast.error("لا يوجد ما يُضاف");
      setBulkOpen(false);
      return;
    }

    setSaving(true);
    const { error } = await supabase.from("recitations").insert(rows);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(`تم تسجيل ${rows.length} تسميع`);
    setBulkOpen(false);
    load();
  }

  async function remove(r: FullRecitation) {
    if (!confirm("حذف هذا التسميع؟")) return;
    const { error } = await supabase.from("recitations").delete().eq("id", r.id);
    if (error) return toast.error(error.message);
    toast.success("تم الحذف");
    load();
  }

  const canHalaqahHere = roles.includes("halaqah") && studentTeacherId === user?.id;
  function canModify(r: FullRecitation) {
    return canEditAll || r.teacher_id === user?.id;
  }

  async function saveHadith(e: React.FormEvent) {
    e.preventDefault();
    if (hadithNums.length === 0) return toast.error("اختر حديثاً واحداً على الأقل");
    const already = hadithNums.filter((n) => hadiths.some((h) => h.hadith_number === n));
    const toSave = hadithNums.filter((n) => !already.includes(n));
    if (already.length) toast.warning(`الأحاديث المُسجَّلة مسبقاً تم تجاهلها: ${already.join("، ")}`);
    if (toSave.length === 0) { setHadithOpen(false); return; }
    const rows = toSave.map((n) => ({
      student_id: studentId, teacher_id: user!.id,
      hadith_number: n, grade: hadithGrade,
      notes: hadithNotes || null, recitation_date: hadithDate,
      recitation_type: (canEditAll || canHalaqahHere) ? hadithType : "new",
    }));
    const { error } = await supabase.from("hadith_recitations").insert(rows as any);
    if (error) return toast.error(error.message);
    toast.success(`تم تسجيل ${toSave.length} حديث`);
    setHadithOpen(false);
    load();
  }
  async function removeHadith(id: string) {
    if (!confirm("حذف هذا الحديث؟")) return;
    const { error } = await supabase.from("hadith_recitations").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("تم الحذف");
    load();
  }

  // ========= Probes =========
  function openNewProbe(prefillJuz?: number) {
    setEditingProbe(null);
    setProbeJuz(prefillJuz ?? "");
    setProbeGrade("excellent");
    setProbeNotes("");
    setProbeDate(new Date().toISOString().slice(0, 10));
    setProbePoints("");
    setProbeType("new");
    setProbeOpen(true);
  }
  function openEditProbe(p: FullProbe) {
    setEditingProbe(p);
    setProbeJuz(p.juz_number);
    setProbeGrade(p.grade ?? "excellent");
    setProbeNotes(p.notes ?? "");
    setProbeDate(p.probe_date);
    setProbePoints((p as any).points ?? "");
    setProbeType(((p.recitation_type as "new" | "old") ?? "new"));
    setProbeOpen(true);
  }
  async function saveProbe(e: React.FormEvent) {
    e.preventDefault();
    if (!probeJuz) return toast.error("اختر الجزء");
    if (!editingProbe) {
      const dup = probes.find((p) => p.juz_number === Number(probeJuz));
      if (dup) {
        toast.warning(`الجزء ${probeJuz} مُسبر مسبقاً — لا يمكن تكراره.`);
        setProbeOpen(false);
        return;
      }
    }
    const payload: any = {
      student_id: studentId,
      teacher_id: user!.id,
      juz_number: Number(probeJuz),
      grade: probeGrade,
      notes: probeNotes || null,
      probe_date: probeDate,
      points: probePoints === "" ? 0 : Number(probePoints),
      recitation_type: (canEditAll || canHalaqahHere) ? probeType : "new",
    };
    if (editingProbe) {
      const { error } = await supabase.from("probes").update(payload).eq("id", editingProbe.id);
      if (error) return toast.error(error.message);
      toast.success("تم التحديث");
    } else {
      const { error } = await supabase.from("probes").insert(payload);
      if (error) return toast.error(error.message);
      toast.success("تم تسجيل السبر");
    }
    setProbeOpen(false);
    load();
  }
  async function removeProbe(p: FullProbe) {
    if (!confirm("حذف هذا السبر؟")) return;
    const { error } = await supabase.from("probes").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    toast.success("تم الحذف");
    load();
  }

  // ========= Points & Attendance =========
  const canAdjustPoints = canEditAll || canHalaqahHere;
  const canManageAttendance = canEditAll;
  const isHalaqahTeacher = roles.includes("halaqah");

  async function addManualPoints(sign: 1 | -1) {
    if (!manualPoints || Number(manualPoints) <= 0) return toast.error("أدخل عدد النقاط");
    const pts = sign * Number(manualPoints);
    const { error } = await supabase.from("point_events").insert({
      student_id: studentId,
      points: pts,
      source: "manual",
      reason: manualReason || (sign > 0 ? "إضافة يدوية" : "خصم يدوي"),
      created_by: user!.id,
    });
    if (error) return toast.error(error.message);
    toast.success(sign > 0 ? "تمت الإضافة" : "تم الخصم");
    setManualPoints("");
    setManualReason("");
    load();
  }

  async function removePointEvent(id: string) {
    if (!confirm("حذف هذه الحركة؟")) return;
    const { error } = await supabase.from("point_events").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("تم الحذف");
    load();
  }
  async function addAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (attDates.length === 0) return toast.error("اختر يوماً واحداً على الأقل من اللوحة");
    const rows = attDates.map((d) => ({
      student_id: studentId,
      attendance_date: d,
      status: attStatus,
      created_by: user!.id,
    }));
    const { error } = await supabase.from("attendance").insert(rows);
    if (error) return toast.error(error.message);
    toast.success(`تم تسجيل ${attDates.length} حضور`);
    setAttDates([]);
    load();
  }



  async function removeAttendance(id: string) {
    if (!confirm("حذف هذا الحضور؟")) return;
    const { error } = await supabase.from("attendance").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("تم الحذف");
    load();
  }

  if (loading) return <p className="text-center py-10">جاري التحميل...</p>;
  if (loadError) return <div className="text-center py-10"><p>تعذر جلب معلومات الطالب. تحقق من الاتصال وحاول مجددًا.</p><Button className="mt-4" onClick={() => { setLoading(true); load(); }}>إعادة المحاولة</Button></div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => router.history.back()}><ArrowRight className="size-4" /> رجوع</Button>
          <h1 className="text-xl font-bold">{name}</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary flex items-center gap-1.5">
            <Award className="size-4" /> {totalPoints} نقطة
          </div>
          <Button variant="outline" size="sm" onClick={openInfo}>
            <Info className="size-4" /> معلومات الطالب
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={changeTab}>
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:flex">
          <TabsTrigger value="recitations" className="w-full sm:flex-1">التسميعات</TabsTrigger>
          <TabsTrigger value="probes" className="w-full sm:flex-1">سبر الأجزاء</TabsTrigger>
          <TabsTrigger value="hadiths" className="w-full sm:flex-1">الأربعين النووية</TabsTrigger>
          <TabsTrigger value="points" className="w-full sm:flex-1">النقاط</TabsTrigger>
          {(canManageAttendance || isHalaqahTeacher) && (
            <TabsTrigger value="attendance" className="w-full sm:flex-1">الحضور</TabsTrigger>
          )}
          {canEditAll && (
            <TabsTrigger value="achievements" className="w-full sm:flex-1">الإنجازات</TabsTrigger>
          )}
        </TabsList>
        {canEditAll && activeTab === "achievements" && <AchievementsPanel studentId={studentId} />}

        {/* ====== Recitations section ====== */}
        <TabsContent value="recitations" className="space-y-4 pt-3">
          <div className="flex justify-end">
            <Button onClick={openBulk} variant="default"><Layers className="size-4" /> إضافة تسميعات</Button>
          </div>
          <Tabs defaultValue="grid">
            <TabsList>
              <TabsTrigger value="grid">شبكة المصحف</TabsTrigger>
              <TabsTrigger value="list">سجل التسميعات ({recs.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="grid">
              <Card className="p-5">
                <p className="mb-4 text-sm text-muted-foreground">
                  اضغط على أي صفحة أو سورة لتسجيل تسميع جديد. الأبيض = لم يُسمَّع، الأخضر = مُسمَّع، الأصفر = سنة سابقة.
                </p>
                <QuranProgressGrid
                  recitations={recs}
                  onPageClick={(p) => openNew({ kind: "page", page: p })}
                  onSurahClick={(s) => openNew({ kind: "surah", surah: s })}
                />
              </Card>
            </TabsContent>

            <TabsContent value="list">
              <Card className="p-5">
                {recs.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">لا توجد تسميعات.</p>
                ) : (
                  <ul className="divide-y">
                    {recs.map((r) => (
                      <li key={r.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold flex items-center gap-2 flex-wrap">
                            <span>
                              {r.kind === "page"
                                ? `صفحة ${r.page_number} (الجزء ${pageToJuz(r.page_number!)})`
                                : `سورة ${JUZ_30_SURAHS.find((s) => s.number === r.surah_number)?.name}`}
                            </span>
                            <span className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold",
                              (r.recitation_type ?? "new") === "old"
                                ? "bg-archived/40 text-archived-foreground"
                                : "bg-primary/15 text-primary",
                            )}>
                              {(r.recitation_type ?? "new") === "old" ? "قديم" : "حديث"}
                            </span>
                          </div>

                          <div className="text-xs text-muted-foreground">
                            {r.recitation_date} • {r.grade ? GRADE_LABELS[r.grade] : ""}
                            {r.archived && " • أرشيف"}
                          </div>
                          {r.notes && <div className="text-xs mt-1">{r.notes}</div>}
                        </div>
                        {canModify(r) && (
                          <div className="flex gap-1">
                            <Button size="icon" variant="ghost" onClick={() => openEdit(r)}>
                              <Pencil className="size-4" />
                            </Button>
                            <Button size="icon" variant="ghost" onClick={() => remove(r)}>
                              <Trash2 className="size-4 text-destructive" />
                            </Button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </TabsContent>
          </Tabs>
        </TabsContent>

        {/* ====== Probes section ====== */}
        <TabsContent value="probes" className="space-y-4 pt-3">
          {!canEditAll && (
            <p className="text-xs text-muted-foreground">
              السبر يُسجَّل من قِبل المدير أو المعلم المشرف فقط.
            </p>
          )}
          <Card className="p-5">
            <p className="mb-4 text-sm text-muted-foreground">
              {canEditAll
                ? "اضغط على أي جزء لتسجيل سبر جديد. الأبيض = لم يُسبر، الأخضر = مُسبر (السنة الحالية)، الأصفر = سنة سابقة."
                : "عرض حالة سبر الأجزاء للطالب."}
            </p>
            <JuzProbeGrid
              probes={probes}
              onJuzClick={canEditAll ? (j) => openNewProbe(j) : undefined}
            />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-bold">سجل السبر ({probes.length})</h2>
            {probes.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">لا يوجد سبر مسجَّل.</p>
            ) : (
              <ul className="divide-y">
                {probes.map((p) => (
                  <li key={p.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold flex items-center gap-2 flex-wrap">
                        <span>سبر الجزء {p.juz_number}</span>
                        <span className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          (p.recitation_type ?? "new") === "old"
                            ? "bg-archived/40 text-archived-foreground"
                            : "bg-primary/15 text-primary",
                        )}>
                          {(p.recitation_type ?? "new") === "old" ? "قديم" : "حديث"}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {p.probe_date} • {p.grade ? GRADE_LABELS[p.grade] : ""}
                        {p.archived && " • أرشيف"}
                      </div>
                      {p.notes && <div className="text-xs mt-1">{p.notes}</div>}
                    </div>
                    {canEditAll && (
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" onClick={() => openEditProbe(p)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => removeProbe(p)}>
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </TabsContent>

        {/* ====== Hadiths section ====== */}
        <TabsContent value="hadiths" className="space-y-4 pt-3">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-bold">الأربعين النووية (42 حديث)</h2>
              <Button size="sm" onClick={() => { setHadithNums([]); setHadithGrade("excellent"); setHadithNotes(""); setHadithDate(new Date().toISOString().slice(0,10)); setHadithType("new"); setHadithOpen(true); }}>
                <Layers className="size-4" /> تسجيل حديث
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {NAWAWI_HADITHS.map((h) => {
                const recs = hadiths.filter((x) => x.hadith_number === h.number);
                const current = recs.find((x) => !x.archived);
                const archived = !current && recs.some((x) => x.archived);
                const isOld = current && (current.recitation_type ?? "new") === "old";
                const canRecord = !current;
                return (
                  <div key={h.number} className={cn(
                    "rounded-md border px-3 py-2 text-sm flex items-center justify-between gap-2 transition",
                    !current && !archived && "bg-card hover:bg-accent cursor-pointer",
                    current && !isOld && "bg-recited text-recited-foreground border-recited",
                    current && isOld && "bg-archived text-archived-foreground border-archived/70",
                    archived && "bg-archived text-archived-foreground border-archived/70 hover:bg-archived/80 cursor-pointer",
                  )}
                    onClick={() => {
                      if (!canRecord) return;
                      setHadithNums([h.number]);
                      setHadithGrade("excellent");
                      setHadithNotes("");
                      setHadithDate(new Date().toISOString().slice(0,10));
                      setHadithType("new");
                      setHadithOpen(true);
                    }}
                    role={canRecord ? "button" : undefined}
                  >
                    <span><span className="font-bold">{h.number}.</span> {h.title}</span>
                    {current && (canEditAll || current.teacher_id === user?.id || canHalaqahHere) && (
                      <button onClick={(e) => { e.stopPropagation(); removeHadith(current.id); }} className="opacity-70 hover:opacity-100">
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </TabsContent>

        {/* ====== Points section ====== */}
        <TabsContent value="points" className="space-y-4 pt-3">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-muted-foreground">مجموع نقاط الطالب</div>
                <div className="text-4xl font-black text-primary">{totalPoints}</div>
              </div>
              <Award className="size-10 text-primary/40" />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              4 نقاط لكل صفحة قرآن جديدة • نقاط سبر الأوقاف يحددها المعلم • نقاط الأربعين النووية يحددها المعلم • 4 نقاط للحضور • 2 للحضور المتأخر
            </p>
          </Card>

          {canAdjustPoints && (
            <Card className="p-5 space-y-3">
              <h3 className="font-bold">إضافة / خصم نقاط يدوياً</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label>عدد النقاط</Label>
                  <Input type="number" min={1} value={manualPoints}
                    onChange={(e) => setManualPoints(e.target.value ? Number(e.target.value) : "")} />
                </div>
                <div className="sm:col-span-2">
                  <Label>السبب</Label>
                  <Input value={manualReason} onChange={(e) => setManualReason(e.target.value)} placeholder="اختياري" />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="button" onClick={() => addManualPoints(1)}>
                  <Plus className="size-4" /> إضافة
                </Button>
                <Button type="button" variant="outline" onClick={() => addManualPoints(-1)}>
                  <Minus className="size-4" /> خصم
                </Button>
              </div>
            </Card>
          )}

          {(() => {
            const order = ["recitation", "probe", "hadith", "attendance", "manual"];
            const extra = Array.from(new Set(pointEvents.map((e) => e.source))).filter((s) => !order.includes(s));
            const groups = [...order, ...extra].map((source) => {
              const items = pointEvents.filter((e) => e.source === source);
              return { source, items, total: items.reduce((s, i) => s + i.points, 0) };
            });
            const grand = groups.reduce((s, g) => s + g.total, 0);
            const selectedPointGroup = groups.some((group) => group.source === activePointGroup)
              ? activePointGroup
              : groups[0]?.source ?? "recitation";
            return (
              <Card className="p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-bold">سجل النقاط ({pointEvents.length})</h3>
                  <div className="text-sm">
                    المجموع الكلي: <span className="font-black text-primary text-lg">{grand}</span> نقطة
                  </div>
                </div>
                <Tabs value={selectedPointGroup} onValueChange={changePointGroup}>
                  <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-5" aria-label="أقسام سجل النقاط">
                    {groups.map((group) => (
                      <TabsTrigger
                        key={group.source}
                        value={group.source}
                        className="flex h-auto min-h-12 w-full flex-col gap-0.5 whitespace-normal px-2 py-2 text-xs leading-5 sm:text-sm"
                      >
                        <span>{sourceLabel(group.source)}</span>
                        <span className="text-xs font-bold text-primary">{group.total} نقطة</span>
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {groups.map((g) => (
                    <TabsContent key={g.source} value={g.source} className="mt-4">
                      <div className="rounded-lg border overflow-hidden">
                        <div className="flex items-center justify-between gap-3 bg-primary/5 px-4 py-3">
                          <span className="font-bold text-sm">{sourceLabel(g.source)}</span>
                          <span className="text-sm">
                            المجموع: <span className="font-bold text-primary">{g.total}</span> نقطة
                          </span>
                        </div>
                        {g.items.length === 0 ? (
                          <p className="px-4 py-3 text-xs text-muted-foreground">لا توجد نقاط في هذه الخانة.</p>
                        ) : (
                          <ul className="divide-y">
                            {g.items.map((e) => (
                              <li key={e.id} className="px-4 py-3 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="font-semibold flex items-center gap-2 flex-wrap">
                                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold",
                                      e.points >= 0 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                                    : "bg-red-500/15 text-red-700 dark:text-red-400")}>
                                      {e.points >= 0 ? `+${e.points}` : e.points}
                                    </span>
                                    {e.archived && <span className="text-[10px] text-muted-foreground">أرشيف</span>}
                                  </div>
                                  {e.reason && <div className="text-xs text-muted-foreground mt-1">{e.reason}</div>}
                                  <div className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleDateString("ar-EG")}</div>
                                </div>
                                {canEditAll && (
                                  <Button size="icon" variant="ghost" onClick={() => removePointEvent(e.id)}>
                                    <Trash2 className="size-4 text-destructive" />
                                  </Button>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </TabsContent>
                  ))}
                </Tabs>
              </Card>
            );
          })()}

        </TabsContent>

        {/* ====== Attendance section ====== */}
        {(canManageAttendance || isHalaqahTeacher) && (
          <TabsContent value="attendance" className="space-y-4 pt-3">
            {canManageAttendance && (
              <Card className="p-5 space-y-3">
                <h3 className="font-bold flex items-center gap-2"><CalendarCheck className="size-4" /> تسجيل حضور</h3>
                <form onSubmit={addAttendance} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label>الحالة</Label>
                      <Select value={attStatus} onValueChange={(v) => setAttStatus(v as any)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="present">حاضر (+4)</SelectItem>
                          <SelectItem value="late">حضور متأخر (+2)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-end">
                      <div className="text-sm text-muted-foreground">
                        الأيام المحددة: <strong className="text-foreground">{attDates.length}</strong>
                      </div>
                    </div>
                  </div>

                  <AttendanceCalendar
                    selected={attDates}
                    recorded={attendance.map((a: any) => a.attendance_date)}
                    onToggle={(d) =>
                      setAttDates((prev) =>
                        prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
                      )
                    }
                  />

                  <div className="flex gap-2">
                    <Button type="submit" disabled={attDates.length === 0}>
                      تسجيل الحضور ({attDates.length})
                    </Button>
                    {attDates.length > 0 && (
                      <Button type="button" variant="outline" onClick={() => setAttDates([])}>
                        محو التحديد
                      </Button>
                    )}
                  </div>
                </form>


              </Card>
            )}
            <Card className="p-5">
              <h3 className="font-bold mb-3">سجل الحضور ({attendance.length})</h3>
              {attendance.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">لا يوجد حضور مسجَّل.</p>
              ) : (
                <ul className="divide-y">
                  {attendance.map((a) => (
                    <li key={a.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{a.attendance_date}</div>
                        <div className="text-xs text-muted-foreground">
                          {a.status === "present" ? "حاضر (+4)" : "حضور متأخر (+2)"}
                          {a.archived && " • أرشيف"}
                        </div>
                      </div>
                      {canManageAttendance && (
                        <Button size="icon" variant="ghost" onClick={() => removeAttendance(a.id)}>
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* Hadith dialog */}
      <Dialog open={hadithOpen} onOpenChange={setHadithOpen}>
        <DialogContent dir="rtl">
          <DialogHeader><DialogTitle>تسجيل حديث</DialogTitle></DialogHeader>
          <form onSubmit={saveHadith} className="space-y-3">
            <div>
              <Label>الأحاديث (يمكن اختيار أكثر من حديث)</Label>
              <div className="mt-1 max-h-56 space-y-1 overflow-y-auto rounded-md border p-2">
                {NAWAWI_HADITHS.map((h) => {
                  const selected = hadithNums.includes(h.number);
                  const done = hadiths.some((x) => x.hadith_number === h.number);
                  return (
                    <button
                      type="button"
                      key={h.number}
                      disabled={done}
                      onClick={() =>
                        setHadithNums((prev) =>
                          prev.includes(h.number) ? prev.filter((n) => n !== h.number) : [...prev, h.number],
                        )
                      }
                      className={cn(
                        "flex w-full items-center gap-2 rounded px-2 py-1 text-right text-sm transition",
                        done && "opacity-40 cursor-not-allowed",
                        !done && selected && "bg-primary text-primary-foreground",
                        !done && !selected && "hover:bg-accent",
                      )}
                    >
                      <span className="font-bold">{h.number}.</span> {h.title}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">كل حديث يُمنح نقطتان تلقائياً.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>التاريخ</Label>
                <Input type="date" value={hadithDate} onChange={(e) => setHadithDate(e.target.value)} required />
              </div>
              <div>
                <Label>التقييم</Label>
                <Select value={hadithGrade} onValueChange={setHadithGrade}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(GRADE_LABELS).map(([v, l]) => (
                      <SelectItem key={v} value={v}>{l}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(canEditAll || canHalaqahHere) && (
              <div>
                <Label>نوع التسميع</Label>
                <Select value={hadithType} onValueChange={(v) => setHadithType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">حديث</SelectItem>
                    <SelectItem value="old">قديم</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>ملاحظات</Label>
              <Textarea rows={2} value={hadithNotes} onChange={(e) => setHadithNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit">تسجيل</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Single recitation dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>{editing ? "تعديل تسميع" : "تسميع جديد"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={save} className="space-y-3">
            <div>
              <Label>النوع</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="page">صفحة (الأجزاء 1–29)</SelectItem>
                  <SelectItem value="surah">سورة (جزء عمَّ)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {kind === "page" ? (
              <div>
                <Label>رقم الصفحة (1–581)</Label>
                <Input type="number" min={1} max={581} value={pageNum}
                  onChange={(e) => setPageNum(e.target.value ? Number(e.target.value) : "")} required />
              </div>
            ) : (
              <div>
                <Label>السورة</Label>
                <Select value={String(surahNum)} onValueChange={(v) => setSurahNum(Number(v))}>
                  <SelectTrigger><SelectValue placeholder="اختر سورة" /></SelectTrigger>
                  <SelectContent>
                    {JUZ_30_SURAHS.map((s) => (
                      <SelectItem key={s.number} value={String(s.number)}>سورة {s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>التاريخ</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div>
                <Label>التقييم</Label>
                <Select value={grade} onValueChange={setGrade}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(GRADE_LABELS).map(([v, l]) => (
                      <SelectItem key={v} value={v}>{l}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(canEditAll || canHalaqahHere) && (
              <div>
                <Label>نوع التسميع</Label>
                <Select value={recType} onValueChange={(v) => setRecType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">حديث</SelectItem>
                    <SelectItem value="old">قديم</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <Label>ملاحظات</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit">{editing ? "حفظ" : "تسجيل"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk add dialog */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>إضافة مجموعة تسميعات</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveBulk} className="space-y-4">
            <Tabs value={bulkTab} onValueChange={(v) => setBulkTab(v as any)}>
              <TabsList className="w-full">
                <TabsTrigger value="pages" className="flex-1">نطاق صفحات</TabsTrigger>
                <TabsTrigger value="surahs" className="flex-1">سور جزء عمَّ</TabsTrigger>
              </TabsList>

              <TabsContent value="pages" className="space-y-3 pt-3">
                <p className="text-sm text-muted-foreground">
                  أدخل من صفحة كذا إلى صفحة كذا، وسيتم تسجيل كل صفحة في النطاق كتسميع.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>من صفحة</Label>
                    <Input type="number" min={1} max={TOTAL_PAGES} value={fromPage}
                      onChange={(e) => setFromPage(e.target.value ? Number(e.target.value) : "")} />
                  </div>
                  <div>
                    <Label>إلى صفحة</Label>
                    <Input type="number" min={1} max={TOTAL_PAGES} value={toPage}
                      onChange={(e) => setToPage(e.target.value ? Number(e.target.value) : "")} />
                  </div>
                </div>
                {fromPage && toPage && Number(toPage) >= Number(fromPage) && (
                  <p className="text-xs text-muted-foreground">
                    سيتم تسجيل {Number(toPage) - Number(fromPage) + 1} صفحة.
                  </p>
                )}
              </TabsContent>

              <TabsContent value="surahs" className="space-y-3 pt-3">
                <p className="text-sm text-muted-foreground">اختر السور التي قام بتسميعها (يمكن اختيار أكثر من سورة).</p>
                <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto rounded-md border p-2 sm:grid-cols-3">
                  {JUZ_30_SURAHS.map((s) => {
                    const checked = selectedSurahs.has(s.number);
                    return (
                      <button
                        type="button"
                        key={s.number}
                        onClick={() => toggleSurah(s.number)}
                        className={cn(
                          "rounded-md border px-2 py-1.5 text-right text-sm transition",
                          checked
                            ? "bg-recited text-recited-foreground border-recited"
                            : "bg-card hover:bg-accent",
                        )}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
                {selectedSurahs.size > 0 && (
                  <p className="text-xs text-muted-foreground">{selectedSurahs.size} سورة محددة.</p>
                )}
              </TabsContent>
            </Tabs>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>التاريخ</Label>
                <Input type="date" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} required />
              </div>
              <div>
                <Label>التقييم</Label>
                <Select value={bulkGrade} onValueChange={setBulkGrade}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(GRADE_LABELS).map(([v, l]) => (
                      <SelectItem key={v} value={v}>{l}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(canEditAll || canHalaqahHere) && (
              <div>
                <Label>نوع التسميعات</Label>
                <Select value={bulkType} onValueChange={(v) => setBulkType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">حديث</SelectItem>
                    <SelectItem value="old">قديم</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <Label>ملاحظات (تُطبَّق على كل التسميعات)</Label>
              <Textarea rows={2} value={bulkNotes} onChange={(e) => setBulkNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={saving}>{saving ? "جاري الحفظ..." : "تسجيل الكل"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Probe dialog */}
      <Dialog open={probeOpen} onOpenChange={setProbeOpen}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>{editingProbe ? "تعديل سبر" : "سبر جديد"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveProbe} className="space-y-3">
            <div>
              <Label>الجزء</Label>
              <Select value={probeJuz ? String(probeJuz) : ""} onValueChange={(v) => setProbeJuz(Number(v))}>
                <SelectTrigger><SelectValue placeholder="اختر الجزء" /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                    <SelectItem key={j} value={String(j)}>الجزء {j}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>التاريخ</Label>
                <Input type="date" value={probeDate} onChange={(e) => setProbeDate(e.target.value)} required />
              </div>
              <div>
                <Label>التقييم</Label>
                <Select value={probeGrade} onValueChange={setProbeGrade}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(GRADE_LABELS).map(([v, l]) => (
                      <SelectItem key={v} value={v}>{l}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(canEditAll || canHalaqahHere) && (
              <div>
                <Label>نوع التسميع</Label>
                <Select value={probeType} onValueChange={(v) => setProbeType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">حديث</SelectItem>
                    <SelectItem value="old">قديم</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>النقاط المستحقة</Label>
              <Input type="number" min={0} value={probePoints}
                onChange={(e) => setProbePoints(e.target.value ? Number(e.target.value) : "")}
                placeholder="عدد النقاط" />
            </div>
            <div>
              <Label>ملاحظات</Label>
              <Textarea rows={2} value={probeNotes} onChange={(e) => setProbeNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="submit">{editingProbe ? "حفظ" : "تسجيل"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Student info dialog */}
      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
        <DialogContent dir="rtl" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>معلومات الطالب</DialogTitle>
          </DialogHeader>
          {!info ? (
            <p className="py-6 text-center text-sm text-muted-foreground">جاري التحميل...</p>
          ) : (
            <div className="rounded-lg border bg-card p-4 text-sm">
              {infoEdit ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {INFO_FIELDS.map(([k, label]) => (
                    <div key={k} className="space-y-1">
                      <Label className="text-xs">{label}</Label>
                      <Input
                        type={k === "birth_year" ? "number" : "text"}
                        value={(infoEdit as any)[k] ?? ""}
                        onChange={(e) => setInfoEdit({ ...infoEdit, [k]: k === "birth_year" ? (e.target.value ? Number(e.target.value) : null) : e.target.value })}
                      />
                    </div>
                  ))}
                  <div className="col-span-full mt-2 flex gap-2">
                    <Button size="sm" onClick={saveInfo}>حفظ</Button>
                    <Button size="sm" variant="ghost" onClick={() => setInfoEdit(null)}>إلغاء</Button>
                  </div>
                </div>
              ) : (
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <InfoRow label="اسم الطالب" value={info.full_name} />
                <InfoRow label="كنية الطالب" value={info.nickname} />
                <InfoRow label="اسم الأب" value={info.father_name} />
                <InfoRow label="اسم الأم" value={info.mother_name} />
                <InfoRow label="المرحلة الدراسية" value={info.grade_level} />
                <InfoRow label="عام الميلاد" value={info.birth_year != null ? String(info.birth_year) : null} />
                <InfoRow label="هاتف الأب" value={info.father_phone} />
                <InfoRow label="هاتف الأم" value={info.mother_phone} />
                <InfoRow label="رقم التواصل (واتساب)" value={info.contact_phone} />
                <InfoRow label="عمل الأب" value={info.father_job} />
                <InfoRow label="العنوان" value={info.address} full />
              </dl>
              )}
              {canEditAll && !infoEdit && (
                <div className="mt-4 flex gap-2 border-t pt-3">
                  <Button size="sm" variant="outline" onClick={() => setInfoEdit({ ...info })}>
                    <Pencil className="size-4" /> تعديل المعلومات
                  </Button>
                  <Button size="sm" variant="destructive" onClick={deleteStudent}>
                    <Trash2 className="size-4" /> حذف الطالب
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function sourceLabel(s: string): string {
  switch (s) {
    case "recitation": return "تسميع قرآن";
    case "probe": return "سبر الأوقاف";
    case "hadith": return "الأربعين النووية";
    case "attendance": return "حضور";
    case "manual": return "يدوي";
    default: return s;
  }
}

function InfoRow({ label, value, full }: { label: string; value: string | null; full?: boolean }) {
  return (
    <div className={full ? "sm:col-span-2" : undefined}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value || "—"}</dd>
    </div>
  );
}

function AchievementsPanel({ studentId }: { studentId: string }) {
  const { user } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await singleFlight(`achievements:${user?.id}:${studentId}`, async () =>
        await supabase.rpc("get_student_achievements", { _student_id: studentId }));
      if (!active) return;
      setRows((data ?? []) as any[]);
      setLoaded(true);
    })();
    return () => { active = false; };
  }, [studentId, user?.id]);
  return (
    <TabsContent value="achievements" className="space-y-3 pt-3">
      <Card className="p-5">
        <h2 className="mb-3 font-bold">إنجازات الطالب (الأرشيف)</h2>
        {!loaded ? (
          <p className="text-sm text-muted-foreground">جاري التحميل...</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">لا توجد دورات بعد.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((c) => (
              <li key={c.course_id} className={cn(
                "rounded-lg border p-4",
                c.is_current ? "bg-primary/5 border-primary/30" : "bg-card"
              )}>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="font-bold">
                    {c.course_name} — {c.course_year}
                    {c.is_current && <span className="mr-2 text-xs rounded-full bg-primary text-primary-foreground px-2 py-0.5">الحالية</span>}
                  </div>
                  <div className="text-2xl font-black text-primary">{c.total_points} <span className="text-xs font-normal text-muted-foreground">نقطة</span></div>
                </div>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <Stat label="صفحات" value={c.pages_count} />
                  <Stat label="سور" value={c.surahs_count} />
                  <Stat label="سبر أجزاء" value={c.probes_count} />
                  <Stat label="أحاديث" value={c.hadiths_count} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </TabsContent>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border bg-background/50 px-2 py-1.5 text-center">
      <div className="text-muted-foreground">{label}</div>
      <div className="font-bold">{value}</div>
    </div>
  );
}

