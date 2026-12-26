import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ArrowRight, BookOpen, Info, Pencil, Trash2 } from "lucide-react";
import { QuranProgressGrid, type RecitationLite } from "@/components/QuranProgressGrid";
import { JuzProbeGrid, type ProbeLite } from "@/components/JuzProbeGrid";
import { GRADE_LABELS, JUZ_30_SURAHS } from "@/lib/quran-data";
import { NAWAWI_HADITHS } from "@/lib/hadith-data";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth, canManageStudents } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { readStudentOverview } from "@/lib/student-data";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/student/$studentId")({
  head: () => ({
    meta: [
      { title: "تسميعات الطالب | مسجد الغفران" },
      { name: "description", content: "عرض تسميعات الطالب وسبر الأجزاء والأحاديث وسجل النقاط في مسجد الغفران." },
      { property: "og:title", content: "تسميعات الطالب | مسجد الغفران" },
      { property: "og:description", content: "عرض تسميعات الطالب وسبر الأجزاء والأحاديث وسجل النقاط في مسجد الغفران." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StudentView,
});

interface StudentInfo {
  full_name: string;
  nickname: string | null;
  father_name: string | null;
  mother_name: string | null;
  grade_level: string | null;
  birth_year: number | null;
  contact_phone: string | null;
  father_phone: string | null;
  mother_phone: string | null;
  address: string | null;
  father_job: string | null;
}

interface ProbeRow extends ProbeLite {
  grade: string | null;
  notes: string | null;
  probe_date: string;
  recitation_type?: string | null;
}

interface HadithRow {
  id: string;
  hadith_number: number;
  grade: string | null;
  notes: string | null;
  recitation_date: string;
  archived: boolean;
  recitation_type?: string | null;
}

interface PointEventRow {
  id: string;
  points: number;
  source: string;
  reason: string | null;
  created_at: string;
  academic_year: number | null;
  archived: boolean;
}

const POINT_SOURCE_LABELS: Record<string, string> = {
  recitation: "التسميعات",
  probe: "سبر الأجزاء في الأوقاف",
  hadith: "الأربعين النووية",
  attendance: "الحضور",
  manual: "النقاط الإضافية",
};

function StudentView() {
  const { studentId } = Route.useParams();
  const router = useRouter();
  const { session, roles } = useAuth();
  const canManage = canManageStudents(roles);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editForm, setEditForm] = useState({
    full_name: "", nickname: "", father_name: "", mother_name: "",
    grade_level: "", birth_year: "", contact_phone: "", father_phone: "",
    mother_phone: "", address: "", father_job: "",
  });
  const [activeTab, setActiveTab] = useState("recitations");
  const [activePointGroup, setActivePointGroup] = useState("recitation");
  useEffect(() => {
    const saved = sessionStorage.getItem(`student:tab:${studentId}`);
    if (saved) setActiveTab(saved);
    const savedPointGroup = sessionStorage.getItem(`student:points:${studentId}`);
    if (savedPointGroup) setActivePointGroup(savedPointGroup);
  }, [studentId]);
  function changeTab(v: string) {
    setActiveTab(v);
    if (v === "recitations") sessionStorage.removeItem(`student:tab:${studentId}`);
    else sessionStorage.setItem(`student:tab:${studentId}`, v);
  }
  function changePointGroup(value: string) {
    setActivePointGroup(value);
    sessionStorage.setItem(`student:points:${studentId}`, value);
  }
  const [name, setName] = useState<string>("");
  const [recitations, setRecitations] = useState<RecitationLite[]>([]);
  const [full, setFull] = useState<any[]>([]);
  const [probes, setProbes] = useState<ProbeRow[]>([]);
  const [hadiths, setHadiths] = useState<HadithRow[]>([]);
  const [pointEvents, setPointEvents] = useState<PointEventRow[]>([]);
  const [totalPoints, setTotalPoints] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  const [infoOpen, setInfoOpen] = useState(false);
  const [info, setInfo] = useState<StudentInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    (async () => {
      try {
        const data = await readStudentOverview(studentId);
        if (!active) return;
        setName(data.basic?.full_name ?? "");
        setRecitations(data.recitations as RecitationLite[]);
        setFull(data.recitations);
        setProbes(data.probes as ProbeRow[]);
        setHadiths(data.hadiths as HadithRow[]);
        setPointEvents(data.point_events as PointEventRow[]);
        setTotalPoints(data.total_points);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [studentId, retry]);

  async function openInfo() {
    setInfoOpen(true);
    if (info) return;
    setInfoLoading(true);
    const { data } = await supabase
      .from("students")
      .select("full_name, nickname, father_name, mother_name, grade_level, birth_year, contact_phone, father_phone, mother_phone, address, father_job")
      .eq("id", studentId)
      .maybeSingle();
    setInfo((data as StudentInfo) ?? null);
    setInfoLoading(false);
  }

  function startEdit() {
    if (!info) return;
    setEditForm({
      full_name: info.full_name,
      nickname: info.nickname ?? "",
      father_name: info.father_name ?? "",
      mother_name: info.mother_name ?? "",
      grade_level: info.grade_level ?? "",
      birth_year: info.birth_year != null ? String(info.birth_year) : "",
      contact_phone: info.contact_phone ?? "",
      father_phone: info.father_phone ?? "",
      mother_phone: info.mother_phone ?? "",
      address: info.address ?? "",
      father_job: info.father_job ?? "",
    });
    setEditOpen(true);
  }

  async function saveEdit() {
    if (!editForm.full_name.trim()) {
      toast.error("اسم الطالب مطلوب");
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("students")
      .update({
        full_name: editForm.full_name.trim(),
        nickname: editForm.nickname.trim() || null,
        father_name: editForm.father_name.trim() || null,
        mother_name: editForm.mother_name.trim() || null,
        grade_level: editForm.grade_level.trim() || null,
        birth_year: editForm.birth_year ? Number(editForm.birth_year) : null,
        contact_phone: editForm.contact_phone.trim() || null,
        father_phone: editForm.father_phone.trim() || null,
        mother_phone: editForm.mother_phone.trim() || null,
        address: editForm.address.trim() || null,
        father_job: editForm.father_job.trim() || null,
      })
      .eq("id", studentId);
    setSaving(false);
    if (error) {
      toast.error("تعذر حفظ التعديلات");
      return;
    }
    toast.success("تم حفظ التعديلات");
    setEditOpen(false);
    setInfo(null);
    setInfoLoading(true);
    const { data } = await supabase
      .from("students")
      .select("full_name, nickname, father_name, mother_name, grade_level, birth_year, contact_phone, father_phone, mother_phone, address, father_job")
      .eq("id", studentId)
      .maybeSingle();
    setInfo((data as StudentInfo) ?? null);
    setInfoLoading(false);
    setName(editForm.full_name.trim());
  }

  async function confirmDelete() {
    setDeleting(true);
    const { error } = await supabase.from("students").delete().eq("id", studentId);
    setDeleting(false);
    if (error) {
      toast.error("تعذر حذف الطالب");
      return;
    }
    toast.success("تم حذف الطالب");
    router.navigate({ to: "/" });
  }

  if (loading) return <div className="p-10 text-center" dir="rtl">جاري التحميل...</div>;
  if (loadError) return <div className="p-10 text-center" dir="rtl"><p>تعذر جلب معلومات الطالب. تحقق من الاتصال وحاول مجددًا.</p><Button className="mt-4" onClick={() => setRetry((value) => value + 1)}>إعادة المحاولة</Button></div>;
  if (!name) return (
    <div className="p-10 text-center" dir="rtl">
      <p>الطالب غير موجود.</p>
      <Button asChild className="mt-4"><Link to="/">العودة</Link></Button>
    </div>
  );

  const recitedCount = recitations.filter((r) => !r.archived).length;
  const archivedCount = recitations.filter((r) => r.archived).length;
  const probedCount = probes.filter((p) => !p.archived).length;
  const hadithCount = hadiths.filter((h) => !h.archived).length;

  const hadithStatus = new Map<number, "recited" | "archived" | "old">();
  const rank = (v?: string) => (v === "recited" ? 3 : v === "old" ? 2 : v === "archived" ? 1 : 0);
  for (const h of hadiths) {
    const cur = hadithStatus.get(h.hadith_number);
    const next: "recited" | "archived" | "old" = h.archived
      ? "archived"
      : (h.recitation_type ?? "new") === "old"
        ? "old"
        : "recited";
    if (rank(next) > rank(cur)) hadithStatus.set(h.hadith_number, next);
  }

  const groupedPoints = new Map<string, PointEventRow[]>();
  for (const pe of pointEvents) {
    if (pe.archived) continue;
    const list = groupedPoints.get(pe.source) ?? [];
    list.push(pe);
    groupedPoints.set(pe.source, list);
  }
  const orderedSources = ["recitation", "probe", "hadith", "attendance", "manual"];
  const extraSources = Array.from(groupedPoints.keys()).filter((s) => !orderedSources.includes(s));
  const groupTotals = [...orderedSources, ...extraSources].map((source) => {
    const items = groupedPoints.get(source) ?? [];
    return {
      source,
      label: POINT_SOURCE_LABELS[source] ?? source,
      total: items.reduce((sum, i) => sum + i.points, 0),
      items,
    };
  });
  const pointsLogTotal = groupTotals.reduce((sum, g) => sum + g.total, 0);
  const selectedPointGroup = groupTotals.some((group) => group.source === activePointGroup)
    ? activePointGroup
    : groupTotals[0]?.source ?? "recitation";

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="border-b bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <button type="button" onClick={() => router.history.back()} className="flex items-center gap-2 text-sm hover:text-primary">
            <ArrowRight className="size-4" />
            رجوع
          </button>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <BookOpen className="size-5 text-primary" />
            <span className="text-sm font-bold">مسجد الغفران</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold">{name}</h1>
              <div className="mt-2 flex flex-wrap gap-3 text-sm text-muted-foreground">
                <span><strong className="text-recited">{recitedCount}</strong> تسميع في السنة الحالية</span>
                {archivedCount > 0 && (
                  <span><strong className="text-amber-600">{archivedCount}</strong> من سنوات سابقة</span>
                )}
                <span><strong className="text-recited">{probedCount}</strong> جزء مسبور</span>
                <span><strong className="text-recited">{hadithCount}</strong> حديث</span>
              </div>
            </div>
            {session && (
              <Button variant="outline" size="sm" onClick={openInfo}>
                <Info className="size-4" /> معلومات الطالب
              </Button>
            )}
          </div>
          <div className="mt-4 rounded-lg border bg-primary/5 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-muted-foreground">مجموع النقاط</div>
              <div className="text-3xl font-black text-primary">{totalPoints}</div>
            </div>
            <div className="text-xs text-muted-foreground text-left">
              4 نقاط / صفحة جديدة<br/>
              4 حضور • 2 حضور متأخر
            </div>
          </div>
        </Card>


        <Tabs value={activeTab} onValueChange={changeTab} className="mt-6">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1">
            <TabsTrigger value="recitations" className="w-full">التسميعات</TabsTrigger>
            <TabsTrigger value="probes" className="w-full">سبر الأجزاء في الأوقاف</TabsTrigger>
            <TabsTrigger value="hadiths" className="w-full">الأربعين النووية</TabsTrigger>
            <TabsTrigger value="points" className="w-full">سجل النقاط</TabsTrigger>
          </TabsList>

          <TabsContent value="recitations" className="pt-4">
            <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
              <Card className="p-5"><QuranProgressGrid recitations={recitations} /></Card>
              <Card className="p-5 h-fit lg:sticky lg:top-20">
                <h2 className="mb-3 font-bold">سجل التسميعات</h2>
                {full.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لا توجد تسميعات بعد.</p>
                ) : (
                  <ul className="space-y-2 max-h-[60vh] overflow-y-auto">
                    {full.map((r) => {
                      const isOld = (r.recitation_type ?? "new") === "old";
                      return (
                      <li key={r.id} className={`rounded-md border p-3 text-sm ${r.archived || isOld ? "bg-archived/20 border-archived/40" : "bg-recited/10"}`}>
                        <div className="font-semibold flex items-center gap-2 flex-wrap">
                          <span>{r.kind === "page"
                            ? `صفحة ${r.page_number}`
                            : `سورة ${JUZ_30_SURAHS.find((s) => s.number === r.surah_number)?.name ?? r.surah_number}`}</span>
                          {isOld && !r.archived && (
                            <span className="rounded-full bg-archived/40 text-archived-foreground px-2 py-0.5 text-[10px] font-bold">قديم</span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                          <span>{r.recitation_date}</span>
                          {r.grade && <span>{GRADE_LABELS[r.grade]}</span>}
                        </div>
                        {r.notes && <div className="mt-1 text-xs">{r.notes}</div>}
                      </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="probes" className="pt-4">
            <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
              <Card className="p-5">
                <h2 className="mb-3 font-bold">سبر الأجزاء في الأوقاف</h2>
                <JuzProbeGrid probes={probes} />
              </Card>
              <Card className="p-5 h-fit lg:sticky lg:top-20">
                <h2 className="mb-3 font-bold">سجل السبر</h2>
                {probes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">لا يوجد سبر مسجَّل بعد.</p>
                ) : (
                  <ul className="space-y-2 max-h-[60vh] overflow-y-auto">
                    {probes.map((p) => {
                      const isOld = (p.recitation_type ?? "new") === "old";
                      return (
                      <li key={p.id} className={`rounded-md border p-3 text-sm ${p.archived || isOld ? "bg-archived/20 border-archived/40" : "bg-recited/10"}`}>
                        <div className="font-semibold flex items-center gap-2 flex-wrap">
                          <span>سبر الجزء {p.juz_number}</span>
                          {isOld && !p.archived && (
                            <span className="rounded-full bg-archived/40 text-archived-foreground px-2 py-0.5 text-[10px] font-bold">قديم</span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                          <span>{p.probe_date}</span>
                          {p.grade && <span>{GRADE_LABELS[p.grade]}</span>}
                        </div>
                        {p.notes && <div className="mt-1 text-xs">{p.notes}</div>}
                      </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="hadiths" className="pt-4">
            <Card className="p-5">
              <h2 className="mb-3 font-bold">الأربعين النووية (42 حديث)</h2>
              <div className="flex flex-wrap items-center gap-3 text-xs mb-3">
                <Legend className="bg-card border" label="لم يُسمَّع" />
                <Legend className="bg-recited text-recited-foreground" label="مُسمَّع (حديث)" />
                <Legend className="bg-archived text-archived-foreground" label="قديم / سنة سابقة" />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {NAWAWI_HADITHS.map((h) => {
                  const s = hadithStatus.get(h.number);
                  return (
                    <div key={h.number} className={cn(
                      "rounded-md border px-3 py-2 text-sm",
                      !s && "bg-card",
                      s === "recited" && "bg-recited text-recited-foreground border-recited",
                      s === "old" && "bg-archived text-archived-foreground border-archived/70",
                      s === "archived" && "bg-archived text-archived-foreground border-archived/70",
                    )}>
                      <span className="font-bold">{h.number}.</span> {h.title}
                    </div>
                  );
                })}
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="points" className="pt-4">
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="font-bold">سجل النقاط</h2>
                <div className="text-sm">
                  المجموع النهائي: <span className="font-black text-primary text-lg">{pointsLogTotal}</span> نقطة
                </div>
              </div>
              <Tabs value={selectedPointGroup} onValueChange={changePointGroup}>
                <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-5" aria-label="أقسام سجل النقاط">
                  {groupTotals.map((group) => (
                    <TabsTrigger
                      key={group.source}
                      value={group.source}
                      className="flex h-auto min-h-12 w-full flex-col gap-0.5 whitespace-normal px-2 py-2 text-xs leading-5 sm:text-sm"
                    >
                      <span>{group.label}</span>
                      <span className="text-xs font-bold text-primary">{group.total} نقطة</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
                {groupTotals.map((group) => (
                  <TabsContent key={group.source} value={group.source} className="mt-4">
                    <div className="rounded-lg border bg-card/50 overflow-hidden">
                      <div className="flex items-center justify-between gap-3 bg-primary/5 px-4 py-3">
                        <h3 className="font-bold text-sm">{group.label}</h3>
                        <div className="text-sm">
                          المجموع: <span className="font-bold text-primary">{group.total}</span> نقطة
                        </div>
                      </div>
                      {group.items.length === 0 ? (
                        <p className="px-4 py-3 text-xs text-muted-foreground">لا توجد نقاط في هذه الخانة.</p>
                      ) : (
                        <ul className="divide-y">
                          {group.items.map((item) => (
                            <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                              <div className="flex-1 min-w-0">
                                <div className="font-medium truncate">{item.reason || item.source}</div>
                                <div className="text-xs text-muted-foreground">
                                  {new Date(item.created_at).toLocaleDateString("ar-SY")}
                                  {item.academic_year ? ` • ${item.academic_year}` : ""}
                                </div>
                              </div>
                              <div className={`font-bold whitespace-nowrap ${item.points >= 0 ? "text-green-600" : "text-red-600"}`}>
                                {item.points > 0 ? "+" : ""}{item.points}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </TabsContent>
                ))}
              </Tabs>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
        <DialogContent dir="rtl" className="sm:max-w-md">
          <DialogHeader><DialogTitle>معلومات الطالب</DialogTitle></DialogHeader>
          {infoLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">جاري التحميل...</p>
          ) : !info ? (
            <p className="py-6 text-center text-sm text-muted-foreground">لا توجد بيانات.</p>
          ) : (
            <div className="rounded-lg border bg-card p-4 text-sm">
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <InfoRow label="اسم الطالب" value={info.full_name} />
                <InfoRow label="كنية الطالب" value={info.nickname} />
                <InfoRow label="اسم الأب" value={info.father_name} />
                <InfoRow label="اسم الأم" value={info.mother_name} />
                <InfoRow label="المرحلة الدراسية" value={info.grade_level} />
                <InfoRow label="عام الميلاد" value={info.birth_year != null ? String(info.birth_year) : null} />
                <InfoRow label="رقم التواصل" value={info.contact_phone} />
                <InfoRow label="رقم الأب" value={info.father_phone} />
                <InfoRow label="رقم الأم" value={info.mother_phone} />
                <InfoRow label="عنوان السكن" value={info.address} />
                <InfoRow label="عمل الأب" value={info.father_job} />
              </dl>
              {canManage && (
                <div className="mt-4 flex gap-2 border-t pt-3">
                  <Button size="sm" variant="outline" onClick={startEdit}>
                    <Pencil className="size-4" /> تعديل المعلومات
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => setDeleteOpen(true)}>
                    <Trash2 className="size-4" /> حذف الطالب
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent dir="rtl" className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>تعديل معلومات الطالب</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <EditField label="اسم الطالب" value={editForm.full_name} onChange={(v) => setEditForm((f) => ({ ...f, full_name: v }))} />
            <EditField label="كنية الطالب" value={editForm.nickname} onChange={(v) => setEditForm((f) => ({ ...f, nickname: v }))} />
            <EditField label="اسم الأب" value={editForm.father_name} onChange={(v) => setEditForm((f) => ({ ...f, father_name: v }))} />
            <EditField label="اسم الأم" value={editForm.mother_name} onChange={(v) => setEditForm((f) => ({ ...f, mother_name: v }))} />
            <EditField label="المرحلة الدراسية" value={editForm.grade_level} onChange={(v) => setEditForm((f) => ({ ...f, grade_level: v }))} />
            <EditField label="عام الميلاد" value={editForm.birth_year} onChange={(v) => setEditForm((f) => ({ ...f, birth_year: v.replace(/[^0-9]/g, "") }))} />
            <EditField label="رقم التواصل" value={editForm.contact_phone} onChange={(v) => setEditForm((f) => ({ ...f, contact_phone: v }))} />
            <EditField label="رقم الأب" value={editForm.father_phone} onChange={(v) => setEditForm((f) => ({ ...f, father_phone: v }))} />
            <EditField label="رقم الأم" value={editForm.mother_phone} onChange={(v) => setEditForm((f) => ({ ...f, mother_phone: v }))} />
            <EditField label="عنوان السكن" value={editForm.address} onChange={(v) => setEditForm((f) => ({ ...f, address: v }))} />
            <EditField label="عمل الأب" value={editForm.father_job} onChange={(v) => setEditForm((f) => ({ ...f, father_job: v }))} />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditOpen(false)}>إلغاء</Button>
            <Button onClick={saveEdit} disabled={saving}>{saving ? "جاري الحفظ..." : "حفظ"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف الطالب</AlertDialogTitle>
            <AlertDialogDescription>
              سيتم حذف الطالب «{info?.full_name}» وجميع تسميعاته ونقاطه نهائياً. هل أنت متأكد؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? "جاري الحذف..." : "حذف نهائي"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EditField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value || "—"}</dd>
    </div>
  );
}

function Legend({ className, label }: { className?: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("inline-block size-4 rounded border", className)} />
      <span>{label}</span>
    </div>
  );
}
