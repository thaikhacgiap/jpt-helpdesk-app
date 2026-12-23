import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  fromDbProject,
  ProjectTask,
  saveProjectToSupabase,
} from "@/lib/project-operations";
import {
  AiProposedAction,
  AiProposedTaskChange,
  verifyAdminAiAccess,
} from "@/lib/ai-agent-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function applyChangesToTasks(
  tasks: ProjectTask[],
  changes: AiProposedTaskChange[],
  nowIso: string
): { nextTasks: ProjectTask[]; updatedCount: number } {
  const changeById = new Map<string, AiProposedTaskChange>();
  for (const ch of changes) {
    if (ch && ch.taskId) changeById.set(ch.taskId, ch);
  }

  let updatedCount = 0;
  const nextTasks = tasks.map((task) => {
    const ch = changeById.get(task.id);
    if (!ch || !ch.after) return task;

    updatedCount++;
    const updated: ProjectTask = { ...task, updatedAt: nowIso };
    const after = ch.after;

    if (after.assignee !== undefined) updated.assignee = String(after.assignee);
    if (after.startDate !== undefined) updated.startDate = String(after.startDate);
    if (after.endDate !== undefined) updated.endDate = String(after.endDate);
    if (after.actualStartDate !== undefined) updated.actualStartDate = String(after.actualStartDate);
    if (after.actualEndDate !== undefined) updated.actualEndDate = String(after.actualEndDate);
    if (after.notes !== undefined) updated.notes = String(after.notes);
    if (after.progress !== undefined && !isNaN(Number(after.progress))) {
      updated.progress = Math.max(0, Math.min(100, Math.round(Number(after.progress))));
    }
    if (
      after.status === "Todo" ||
      after.status === "In Progress" ||
      after.status === "Completed"
    ) {
      updated.status = after.status;
    }

    return updated;
  });

  return { nextTasks, updatedCount };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userEmail = String(body?.userEmail || "").trim();
    const userName = String(body?.userName || userEmail || "Admin").trim();
    const action = body?.action as AiProposedAction | undefined;

    const access = await verifyAdminAiAccess(userEmail);
    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: access.reason || "Chỉ Admin được phép xác nhận thực thi AI." },
        { status: 403 }
      );
    }

    if (
      !action ||
      action.kind !== "project_plan_update" ||
      !action.projectId ||
      !Array.isArray(action.changes) ||
      action.changes.length === 0
    ) {
      return NextResponse.json(
        { success: false, error: "Dữ liệu đề xuất thay đổi không hợp lệ hoặc đang trống." },
        { status: 400 }
      );
    }

    const { data: dbRow, error: fetchErr } = await supabase
      .from("projects")
      .select("*")
      .eq("id", action.projectId)
      .maybeSingle();

    if (fetchErr || !dbRow) {
      return NextResponse.json(
        { success: false, error: "Không tìm thấy dự án trên hệ thống." },
        { status: 404 }
      );
    }

    const project = fromDbProject(dbRow);
    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    let planName = project.mainPlanName || "M-Plan";

    if (!action.planTarget || action.planTarget === "main") {
      const res = applyChangesToTasks(project.plan || [], action.changes, nowIso);
      project.plan = res.nextTasks;
      updatedCount = res.updatedCount;

      const nonHeader = project.plan.filter((t) => !t.isHeader && t.level !== "phase");
      if (nonHeader.length > 0) {
        project.progress = Math.round(
          nonHeader.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / nonHeader.length
        );
      }
    } else {
      const existingSub = (project.subPlans || []).find((sp) => sp.id === action.planTarget);
      if (!existingSub) {
        return NextResponse.json(
          { success: false, error: "Không tìm thấy bảng S-Plan đích trong dự án." },
          { status: 404 }
        );
      }
      planName = existingSub.name;
      const res = applyChangesToTasks(existingSub.tasks || [], action.changes, nowIso);
      updatedCount = res.updatedCount;
      project.subPlans = (project.subPlans || []).map((sp) =>
        sp.id === action.planTarget ? { ...sp, tasks: res.nextTasks, updatedAt: nowIso } : sp
      );
    }

    if (updatedCount === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Không khớp được công việc nào (bảng kế hoạch có thể vừa được thay đổi trước đó).",
        },
        { status: 409 }
      );
    }

    const saveRes = await saveProjectToSupabase(project);
    if (!saveRes.success) {
      return NextResponse.json(
        { success: false, error: saveRes.error || "Không thể lưu thay đổi lên Supabase." },
        { status: 500 }
      );
    }

    // Best-effort audit trail in operation_logs
    try {
      await supabase.from("operation_logs").insert([
        {
          action: "AI Thực thi Kế hoạch",
          details: `${userName} (${userEmail}) xác nhận AI cập nhật ${updatedCount} dòng trên ${planName} của dự án ${project.code}: ${action.summary}`,
          user_name: userName,
          user_email: userEmail,
          created_at: nowIso,
        },
      ]);
    } catch {}

    return NextResponse.json({
      success: true,
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      planId: action.planTarget || "main",
      planName,
      updatedCount,
      progress: project.progress,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi khi thực thi cập nhật kế hoạch.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
