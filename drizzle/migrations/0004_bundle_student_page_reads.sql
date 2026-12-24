CREATE OR REPLACE FUNCTION public.get_student_overview(_student_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
 SELECT jsonb_build_object(
  'basic', (SELECT to_jsonb(b) FROM public.get_student_basic(_student_id) b LIMIT 1),
  'recitations', COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM public.get_student_recitations(_student_id) r), '[]'::jsonb),
  'probes', COALESCE((SELECT jsonb_agg(to_jsonb(p)) FROM public.get_student_probes(_student_id) p), '[]'::jsonb),
  'hadiths', COALESCE((SELECT jsonb_agg(to_jsonb(h)) FROM public.get_student_hadiths(_student_id) h), '[]'::jsonb),
  'total_points', public.get_student_total_points(_student_id),
  'point_events', COALESCE((SELECT jsonb_agg(to_jsonb(e)) FROM public.get_student_point_events(_student_id) e), '[]'::jsonb)
 );
$$;
REVOKE ALL ON FUNCTION public.get_student_overview(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_overview(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_student_dashboard(_student_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (
  public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'supervisor') OR
  public.has_role(auth.uid(), 'reciter') OR public.has_role(auth.uid(), 'halaqah')
 ) THEN
  RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
 END IF;
 RETURN jsonb_build_object(
  'basic', (SELECT jsonb_build_object('full_name', s.full_name, 'nickname', s.nickname, 'father_name', s.father_name, 'teacher_id', s.teacher_id) FROM public.students s WHERE s.id = _student_id),
  'recitations', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.recitation_date DESC, r.created_at DESC, r.id) FROM public.recitations r WHERE r.student_id = _student_id), '[]'::jsonb),
  'probes', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.probe_date DESC, p.created_at DESC, p.id) FROM public.probes p WHERE p.student_id = _student_id), '[]'::jsonb),
  'hadiths', COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.recitation_date DESC, h.created_at DESC, h.id) FROM public.hadith_recitations h WHERE h.student_id = _student_id), '[]'::jsonb),
  'total_points', public.get_student_total_points(_student_id),
  'point_events', COALESCE((SELECT jsonb_agg(to_jsonb(e)) FROM public.get_student_point_events(_student_id) e), '[]'::jsonb),
  'attendance', COALESCE((SELECT jsonb_agg(to_jsonb(a)) FROM public.get_student_attendance(_student_id) a), '[]'::jsonb)
 );
END;
$$;
REVOKE ALL ON FUNCTION public.get_student_dashboard(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_dashboard(uuid) TO authenticated;