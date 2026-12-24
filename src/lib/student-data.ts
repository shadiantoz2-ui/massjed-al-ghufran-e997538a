import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { singleFlight } from "./single-flight";

const overviewSchema = z.object({
  basic: z.object({
    full_name: z.string(),
    father_name: z.string().nullable().optional(),
    nickname: z.string().nullable().optional(),
    teacher_id: z.string().nullable().optional(),
  }).nullable(),
  recitations: z.array(z.unknown()),
  probes: z.array(z.unknown()),
  hadiths: z.array(z.unknown()),
  total_points: z.number(),
  point_events: z.array(z.unknown()),
  attendance: z.array(z.unknown()).optional(),
});

export function readStudentOverview(studentId: string, userId?: string, deduplicate = true) {
  const read = async () => {
    const { data, error } = await supabase.rpc(
      userId ? "get_student_dashboard" : "get_student_overview",
      { _student_id: studentId },
    );
    if (error) throw error;
    return overviewSchema.parse(data);
  };
  // Identity belongs in the key; no result survives completion or a new read.
  return deduplicate ? singleFlight(`student:${userId ?? "public"}:${studentId}`, read) : read();
}