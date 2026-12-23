import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  fromDbProject,
  ProjectSubPlan,
  ProjectTask,
  saveProjectToSupabase,
} from "@/lib/project-operations";
import { verifyAdminAiAccess } from "@/lib/ai-agent-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeTasks(rawTasks: any[]): ProjectTask[] {
  const ts = Date.now();
  let currentPhase = "";

  return rawTasks
    .filter((t) => t && typeof t === "object" && String(t.title || "").trim() !== "")
    .map((t, idx) => {
      const level =
        t.level === "phase" || t.level === "main" || t.level === "sub" || t.level === "child"
          ? t.level
          : t.isHeader
          ? "phase"
          : "main";
      const title = String(t.title).trim();
      if (level === "phase") currentPhase = title;

      let progress = Number(t.progress);
      if (isNaN(progress)) progress = 0;
      progress = Math.max(0, Math.min(100, Math.round(progress)));

      const status: ProjectTask["status"] =
        progress >= 100 || t.status === "Completed"
          ? "Completed"
          : progress > 0 || t.status === "In Progress"
          ? "In Progress"
          : "Todo";

      return {
        id: `ai-task-${ts}-${idx}`,
        taskIndex: String(t.taskIndex || "").trim() || undefined,
        level,
        isHeader: level === "phase",
        phase: String(t.phase || currentPhase || "").trim(),
        title,
        assignee: String(t.assignee || "").trim(),
        startDate: String(t.startDate || "").trim(),
        endDate: String(t.endDate || "").trim(),
        actualStartDate: String(t.actualStartDate || "").trim(),
        actualEndDate: String(t.actualEndDate || "").trim(),
        status,
        progress,
        notes: String(t.notes || "").trim(),
        updatedAt: new Date().toISOString(),
      };
    });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userEmail = String(body?.userEmail || "").trim();
    const projectId = String(body?.projectId || "").trim();
    const targetPlan = String(body?.targetPlan || "main").trim(); // "main" | existing subPlan.id | "new_subplan"
    const newSubPlanName = String(body?.newSubPlanName || "").trim();
    const mode: "replace" | "append" = body?.mode === "replace" ? "replace" : "append";
    const incomingTasks = Array.isArray(body?.tasks) ? body.tasks : [];

    const access = await verifyAdminAiAccess(userEmail);
    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: access.reason || "Chỉ Admin được phép thực thi nhập kế hoạch." },
        { status: 403 }
      );
    }

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: "Vui lòng chọn dự án cần nhập kế hoạch." },
        { status: 400 }
      );
    }

    const cleanTasks = sanitizeTasks(incomingTasks);
    if (cleanTasks.length === 0) {
      return NextResponse.json(
        { success: false, error: "Danh sách công việc cần nhập đang trống." },
        { status: 400 }
      );
    }

    const { data: dbRow, error: fetchErr } = await supabase
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .maybeSingle();

    if (fetchErr || !dbRow) {
      return NextResponse.json(
        { success: false, error: "Không tìm thấy dự án trên hệ thống." },
        { status: 404 }
      );
    }

    const project = fromDbProject(dbRow);
    const nowIso = new Date().toISOString();

    let finalPlanId = targetPlan;
    let finalPlanName = project.mainPlanName || "M-Plan";
    let totalTasksInPlan = 0;

    if (targetPlan === "main") {
      const nextPlanTasks =
        mode === "replace" ? cleanTasks : [...(project.plan || []), ...cleanTasks];
      project.plan = nextPlanTasks;
      totalTasksInPlan = nextPlanTasks.length;

      // Recalculate progress from non-header tasks without overwriting project creation startDate/endDate
      const nonHeader = nextPlanTasks.filter((t) => !t.isHeader && t.level !== "phase");
      if (nonHeader.length > 0) {
        project.progress = Math.round(
          nonHeader.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / nonHeader.length
        );
      } else {
        project.progress = 0;
      }
    } else if (targetPlan === "new_subplan") {
      const nextIndex = (project.subPlans?.length || 0) + 1;
      const newId = `splan-${Date.now()}`;
      const spName = newSubPlanName || `S-Plan ${nextIndex} (AI)`;
      const newSubPlan: ProjectSubPlan = {
        id: newId,
        name: spName,
        type: "s-plan",
        tasks: cleanTasks,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      project.subPlans = [...(project.subPlans || []), newSubPlan];
      finalPlanId = newId;
      finalPlanName = spName;
      totalTasksInPlan = cleanTasks.length;
    } else {
      const existingSub = (project.subPlans || []).find((sp) => sp.id === targetPlan);
      if (!existingSub) {
        return NextResponse.json(
          { success: false, error: "Không tìm thấy bảng S-Plan đích trong dự án." },
          { status: 404 }
        );
      }
      const nextSubTasks =
        mode === "replace" ? cleanTasks : [...(existingSub.tasks || []), ...cleanTasks];
      project.subPlans = (project.subPlans || []).map((sp) =>
        sp.id === targetPlan ? { ...sp, tasks: nextSubTasks, updatedAt: nowIso } : sp
      );
      finalPlanName = existingSub.name;
      totalTasksInPlan = nextSubTasks.length;
    }

    const saveRes = await saveProjectToSupabase(project);
    if (!saveRes.success) {
      return NextResponse.json(
        { success: false, error: saveRes.error || "Không thể lưu kế hoạch vào Supabase." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      planId: finalPlanId,
      planName: finalPlanName,
      mode,
      insertedCount: cleanTasks.length,
      totalTasksInPlan,
      progress: project.progress,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi nhập kế hoạch vào dự án.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
