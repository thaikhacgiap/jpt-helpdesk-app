"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Project,
  ProjectMeeting,
  ProjectMeetingAttendee,
  ProjectMeetingActionItem,
  ProjectMeetingTemplate,
} from "@/lib/project-operations";
import { NhanSu } from "@/lib/nhan-su-operations";
import { getCurrentUser } from "@/lib/auth-operations";
import {
  Plus,
  Search,
  BookmarkPlus,
  FileDown,
  Send,
  Trash2,
  X,
  Check,
  Eye,
  Mail,
  Copy,
  FileText,
  Printer,
  Clock,
  CheckCircle2,
  ChevronUp,
  ChevronDown,
} from "lucide-react";

interface ProjectMeetingsTabProps {
  project: Project;
  staffList: NhanSu[];
  onSaveMeetings: (
    meetings: ProjectMeeting[],
    templates?: ProjectMeetingTemplate[]
  ) => Promise<void>;
}

const ACTION_STATUS_OPTIONS: ProjectMeetingActionItem["status"][] = [
  "Chưa bắt đầu",
  "Đang làm",
  "Hoàn thành",
];

function formatNowDateTime(): { dateTime: string; endTime: string } {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, "0");
  const endHour = String((now.getHours() + 1) % 24).padStart(2, "0");
  return {
    dateTime: `${dd}/${mm}/${yyyy}, ${hh}:00 – ${endHour}:00`,
    endTime: `${endHour}:00`,
  };
}

function extractEndTimeFromDateTime(dateTime: string, explicitEndTime?: string): string {
  if (explicitEndTime && explicitEndTime.trim()) return explicitEndTime.trim();
  const rangeMatch = dateTime.match(/[–-]\s*(\d{1,2}:\d{2})/);
  if (rangeMatch?.[1]) return rangeMatch[1];
  const timeMatches = dateTime.match(/\d{1,2}:\d{2}/g);
  if (timeMatches && timeMatches.length > 0) return timeMatches[timeMatches.length - 1];
  return "10:00";
}

function formatSidebarDateTime(dateTime: string): string {
  if (!dateTime) return "Chưa đặt thời gian";
  const parts = dateTime.split(",");
  if (parts.length >= 2) {
    const startTime = parts[1].trim().split(/[–-]/)[0]?.trim() || "";
    return startTime ? `${parts[0].trim()} · ${startTime}` : parts[0].trim();
  }
  return dateTime;
}

function generateMeetingCode(projectCode: string, existingMeetings: ProjectMeeting[]): string {
  const prefix = `MOM-${(projectCode || "PJ").replace(/\s+/g, "")}`;
  let maxNum = existingMeetings.length;
  existingMeetings.forEach((m) => {
    const match = m.code?.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  });
  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getActionStatusPillClass(status: ProjectMeetingActionItem["status"]): string {
  switch (status) {
    case "Hoàn thành":
      return "bg-[#dcf2e4] text-[#14603a] border-[#b7e4c8]";
    case "Đang làm":
      return "bg-[#e3ebff] text-[#1a3f9e] border-[#c4d6ff]";
    case "Chưa bắt đầu":
    default:
      return "bg-[#eceef2] text-[#414a5a] border-[#d8dce4]";
  }
}

function buildOfficialMomHtml(meeting: ProjectMeeting, project: Project, origin: string): string {
  const headerImgSrc = `${origin}/jpt-mom-header.png`;
  const endTimeText = extractEndTimeFromDateTime(meeting.dateTime, meeting.endTime);

  const attendeesRows =
    meeting.attendees.length > 0
      ? meeting.attendees
          .map(
            (a, idx) => `
          <tr>
            <td class="cell">${idx + 1}</td>
            <td class="cell">${escapeHtml(a.name)}</td>
            <td class="cell">${escapeHtml(a.unit || "")}</td>
            <td class="cell">${escapeHtml(a.role || "")}</td>
          </tr>`
          )
          .join("")
      : `<tr><td class="cell" colspan="4" style="text-align:center;color:#666;font-style:italic;">(Chưa cập nhật thành phần tham dự)</td></tr>`;

  const discussionItems = meeting.discussions
    .map((d) => d.trim())
    .filter(Boolean);

  const discussionsHtml =
    discussionItems.length > 0
      ? `<ol style="margin:0;padding-left:20px">${discussionItems
          .map((d) => `<li style="margin-bottom:2px;">${escapeHtml(d)}</li>`)
          .join("")}</ol>`
      : `<p style="margin:0;color:#666;font-style:italic;">(Chưa có nội dung thảo luận)</p>`;

  const actionRows =
    meeting.actionItems.length > 0
      ? meeting.actionItems
          .map(
            (item, idx) => `
          <tr>
            <td class="cell">${idx + 1}</td>
            <td class="cell" style="white-space:pre-wrap;word-break:break-word;">${escapeHtml(item.task)}</td>
            <td class="cell">${escapeHtml(item.owner)}</td>
            <td class="cell">${escapeHtml(item.collaborator || "")}</td>
            <td class="cell">${escapeHtml(item.dueDate || "")}</td>
            <td class="cell" style="white-space:pre-wrap;word-break:break-word;">${escapeHtml(item.notes || "")}</td>
          </tr>`
          )
          .join("")
      : `<tr><td class="cell" colspan="6" style="text-align:center;color:#666;font-style:italic;">(Không có công việc phát sinh)</td></tr>`;

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>Biên bản họp - ${escapeHtml(meeting.code || meeting.title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #fff;
    color: #111;
    font-family: 'Times New Roman', Times, serif;
    font-size: 14px;
    line-height: 1.45;
  }
  .page {
    width: 794px;
    max-width: 100%;
    margin: 0 auto;
    padding: 28px 36px;
    background: #fff;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  @media print {
    .page { width: 100%; padding: 0; margin: 0; }
    .no-print { display: none !important; }
  }
  h1 { margin: 8px 0 0; font-size: 22px; text-align: center; font-weight: bold; }
  h2 { margin: 8px 0 0; font-size: 15px; font-weight: bold; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .cell, th {
    border: 1px solid #888;
    padding: 4px 6px;
    text-align: left;
    vertical-align: top;
    word-wrap: break-word;
  }
  th { font-weight: bold; background: #f8f9fb; }
</style>
</head>
<body>
  <div class="page">
    <img id="mom-header-img" src="${headerImgSrc}" alt="Công ty Cổ phần Công nghệ JProTech" style="display:block;width:100%;height:auto">
    <div style="text-align:right;font-size:12px">Số: ${escapeHtml(meeting.code || "—")}</div>
    <h1>BIÊN BẢN HỌP</h1>
    <div style="text-align:center">Dự án: ${escapeHtml(project.name || project.code)}</div>

    <h2>1. Thông tin cuộc họp</h2>
    <table>
      <colgroup>
        <col style="width:15%">
        <col style="width:35%">
        <col style="width:15%">
        <col style="width:35%">
      </colgroup>
      <tr>
        <td class="cell"><b>Chủ đề</b></td>
        <td colspan="3" class="cell">${escapeHtml(meeting.title)}</td>
      </tr>
      <tr>
        <td class="cell"><b>Thời gian</b></td>
        <td class="cell">${escapeHtml(meeting.dateTime)}</td>
        <td class="cell"><b>Địa điểm</b></td>
        <td class="cell">${escapeHtml(meeting.location)}</td>
      </tr>
      <tr>
        <td class="cell"><b>Chủ trì</b></td>
        <td class="cell">${escapeHtml(meeting.chair)}</td>
        <td class="cell"><b>Thư ký</b></td>
        <td class="cell">${escapeHtml(meeting.secretary)}</td>
      </tr>
    </table>

    <h2>2. Thành phần tham dự</h2>
    <table>
      <colgroup>
        <col style="width:8%">
        <col style="width:27%">
        <col style="width:30%">
        <col style="width:35%">
      </colgroup>
      <tr>
        <th>STT</th>
        <th>Họ tên</th>
        <th>Đơn vị</th>
        <th>Vai trò</th>
      </tr>
      ${attendeesRows}
    </table>

    <h2>3. Nội dung thảo luận</h2>
    ${discussionsHtml}

    <h2>4. Action items</h2>
    <table>
      <colgroup>
        <col style="width:8%">
        <col style="width:32%">
        <col style="width:15%">
        <col style="width:15%">
        <col style="width:9%">
        <col style="width:21%">
      </colgroup>
      <tr>
        <th>STT</th>
        <th>Công việc</th>
        <th>Phụ trách</th>
        <th>Phối hợp</th>
        <th>Hạn</th>
        <th>Ghi chú</th>
      </tr>
      ${actionRows}
    </table>

    <p style="margin:6px 0 0">Cuộc họp kết thúc lúc ${escapeHtml(endTimeText)} cùng ngày.</p>

    <div style="display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:16px;min-height:110px">
      <div>
        <b>Thư ký</b>
        <div style="margin-top:68px;font-weight:bold;">${escapeHtml(meeting.secretary || "")}</div>
      </div>
      <div>
        <b>Chủ trì</b>
        <div style="margin-top:68px;font-weight:bold;">${escapeHtml(meeting.chair || "")}</div>
      </div>
    </div>
  </div>
  <script>
    (function() {
      var img = document.getElementById('mom-header-img');
      function triggerPrint() {
        setTimeout(function() { window.print(); }, 250);
      }
      if (!img || img.complete) {
        window.onload = triggerPrint;
      } else {
        img.onload = triggerPrint;
        img.onerror = triggerPrint;
      }
    })();
  </script>
</body>
</html>`;
}

function AutoResizeTextarea({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(32, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        const el = e.target;
        el.style.height = "auto";
        el.style.height = `${Math.max(32, el.scrollHeight)}px`;
      }}
      placeholder={placeholder}
      className={className}
    />
  );
}

export default function ProjectMeetingsTab({
  project,
  staffList,
  onSaveMeetings,
}: ProjectMeetingsTabProps) {
  const [meetings, setMeetings] = useState<ProjectMeeting[]>(() => project.meetings || []);
  const [customTemplates, setCustomTemplates] = useState<ProjectMeetingTemplate[]>(
    () => project.meetingTemplates || []
  );
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    () => (project.meetings && project.meetings.length > 0 ? project.meetings[0].id : null)
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [draft, setDraft] = useState<ProjectMeeting | null>(
    () => (project.meetings && project.meetings.length > 0 ? { ...project.meetings[0] } : null)
  );
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [isMetaCollapsed, setIsMetaCollapsed] = useState(false);

  // Attendee inline add / edit
  const [isAddingAttendee, setIsAddingAttendee] = useState(false);
  const [editingAttendeeId, setEditingAttendeeId] = useState<string | null>(null);
  const [attendeeForm, setAttendeeForm] = useState<{ name: string; unit: string; role: string }>({
    name: "",
    unit: "JProTech",
    role: "",
  });

  // Modals
  const [isSaveTemplateModalOpen, setIsSaveTemplateModalOpen] = useState(false);
  const [templateNameInput, setTemplateNameInput] = useState("");
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [sendingMomEmail, setSendingMomEmail] = useState(false);
  const [momEmailResult, setMomEmailResult] = useState<{ success: boolean; message: string } | null>(null);

  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef<ProjectMeeting | null>(draft);
  const meetingsRef = useRef<ProjectMeeting[]>(meetings);
  const templatesRef = useRef<ProjectMeetingTemplate[]>(customTemplates);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    meetingsRef.current = meetings;
  }, [meetings]);

  useEffect(() => {
    templatesRef.current = customTemplates;
  }, [customTemplates]);

  // Sync from project prop when project switches or external update arrives (only if not dirty)
  useEffect(() => {
    const incoming = project.meetings || [];
    const incomingTpls = project.meetingTemplates || [];
    setMeetings(incoming);
    setCustomTemplates(incomingTpls);

    if (!isDirty) {
      if (selectedMeetingId) {
        const found = incoming.find((m) => m.id === selectedMeetingId);
        if (found) {
          setDraft({ ...found });
        } else if (incoming.length > 0) {
          setSelectedMeetingId(incoming[0].id);
          setDraft({ ...incoming[0] });
        } else {
          setSelectedMeetingId(null);
          setDraft(null);
        }
      } else if (incoming.length > 0) {
        setSelectedMeetingId(incoming[0].id);
        setDraft({ ...incoming[0] });
      }
    }
  }, [project.id, project.meetings, project.meetingTemplates]);

  const showToast = (msg: string) => {
    setSaveToast(msg);
    setTimeout(() => setSaveToast(null), 2400);
  };

  const persistMeetings = async (
    nextMeetings: ProjectMeeting[],
    nextTemplates?: ProjectMeetingTemplate[],
    toastMsg?: string
  ) => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setIsSaving(true);
    try {
      setMeetings(nextMeetings);
      if (nextTemplates !== undefined) {
        setCustomTemplates(nextTemplates);
      }
      await onSaveMeetings(nextMeetings, nextTemplates ?? templatesRef.current);
      setIsDirty(false);
      if (toastMsg) showToast(toastMsg);
    } finally {
      setIsSaving(false);
    }
  };

  // Debounced auto-save whenever draft changes
  useEffect(() => {
    if (!isDirty || !draft) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      const current = draftRef.current;
      if (!current) return;
      const updatedMeeting: ProjectMeeting = {
        ...current,
        endTime: extractEndTimeFromDateTime(current.dateTime, current.endTime),
        updatedAt: new Date().toISOString(),
      };
      const curList = meetingsRef.current;
      const exists = curList.some((m) => m.id === updatedMeeting.id);
      const nextMeetings = exists
        ? curList.map((m) => (m.id === updatedMeeting.id ? updatedMeeting : m))
        : [updatedMeeting, ...curList];
      persistMeetings(nextMeetings);
    }, 900);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [isDirty, draft]);

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.dateTime.toLowerCase().includes(q) ||
        m.chair.toLowerCase().includes(q) ||
        m.secretary.toLowerCase().includes(q)
    );
  }, [meetings, searchQuery]);

  const updateDraft = (updater: (prev: ProjectMeeting) => ProjectMeeting) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return updater(prev);
    });
    setIsDirty(true);
  };

  const handleSelectMeeting = async (meeting: ProjectMeeting) => {
    if (draft && isDirty) {
      const updated = meetings.map((m) =>
        m.id === draft.id ? { ...draft, updatedAt: new Date().toISOString() } : m
      );
      await persistMeetings(updated);
    }
    setSelectedMeetingId(meeting.id);
    setDraft({ ...meeting });
    setIsDirty(false);
    setIsAddingAttendee(false);
    setEditingAttendeeId(null);
  };

  const handleCreateMeeting = async (template?: ProjectMeetingTemplate) => {
    const currentUser = getCurrentUser();
    const { dateTime, endTime } = formatNowDateTime();
    const nowIso = new Date().toISOString();

    const defaultChair = template?.chair || project.manager || currentUser?.name || "";
    const defaultSecretary = template?.secretary || currentUser?.name || "";

    const baseAttendees: ProjectMeetingAttendee[] =
      template && template.attendees.length > 0
        ? template.attendees.map((a, idx) => ({ ...a, id: `att-${Date.now()}-${idx}` }))
        : defaultChair
          ? [
              {
                id: `att-${Date.now()}-0`,
                name: defaultChair,
                unit: "JProTech",
                role: "Quản lý dự án (PM)",
              },
            ]
          : [];

    const newMeeting: ProjectMeeting = {
      id: `mom-${Date.now()}`,
      code: generateMeetingCode(project.code, meetings),
      title: template
        ? template.titlePattern || template.name
        : `Họp dự án – ${project.code || project.name}`,
      dateTime,
      endTime,
      location: template?.location || "Phòng họp A / Online",
      chair: defaultChair,
      secretary: defaultSecretary,
      attendees: baseAttendees,
      discussions:
        template && template.discussions.length > 0 ? [...template.discussions] : [""],
      actionItems:
        template && template.actionItems.length > 0
          ? template.actionItems.map((it, idx) => ({
              ...it,
              id: `act-${Date.now()}-${idx}`,
            }))
          : [],
      status: "draft",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const baseList =
      draft && isDirty
        ? meetings.map((m) => (m.id === draft.id ? { ...draft, updatedAt: nowIso } : m))
        : meetings;

    const nextMeetings = [newMeeting, ...baseList];
    setSelectedMeetingId(newMeeting.id);
    setDraft(newMeeting);
    setIsAddingAttendee(false);
    setEditingAttendeeId(null);
    await persistMeetings(
      nextMeetings,
      undefined,
      template ? `Đã tạo cuộc họp từ mẫu "${template.name}"` : "Đã tạo biên bản cuộc họp mới"
    );
  };

  const handleDeleteMeeting = async (meetingId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = meetings.find((m) => m.id === meetingId);
    if (!target) return;
    if (!window.confirm(`Xóa biên bản cuộc họp "${target.title}" (${target.code})?`)) return;

    const nextMeetings = meetings.filter((m) => m.id !== meetingId);
    if (selectedMeetingId === meetingId) {
      if (nextMeetings.length > 0) {
        setSelectedMeetingId(nextMeetings[0].id);
        setDraft({ ...nextMeetings[0] });
      } else {
        setSelectedMeetingId(null);
        setDraft(null);
      }
      setIsDirty(false);
    }
    await persistMeetings(nextMeetings, undefined, "Đã xóa biên bản cuộc họp");
  };

  const handleOpenSaveTemplateModal = async () => {
    if (!draft) return;
    // Flush any pending edits first
    if (isDirty) {
      const updatedMeeting: ProjectMeeting = {
        ...draft,
        endTime: extractEndTimeFromDateTime(draft.dateTime, draft.endTime),
        updatedAt: new Date().toISOString(),
      };
      const exists = meetings.some((m) => m.id === updatedMeeting.id);
      const nextMeetings = exists
        ? meetings.map((m) => (m.id === updatedMeeting.id ? updatedMeeting : m))
        : [updatedMeeting, ...meetings];
      setDraft(updatedMeeting);
      await persistMeetings(nextMeetings);
    }
    setTemplateNameInput(draft.title || "Mẫu biên bản họp");
    setIsSaveTemplateModalOpen(true);
  };

  const handleConfirmSaveTemplate = async () => {
    const name = templateNameInput.trim();
    if (!name || !draft) return;

    const newTemplate: ProjectMeetingTemplate = {
      id: `tpl-custom-${Date.now()}`,
      name,
      titlePattern: name,
      location: draft.location,
      chair: draft.chair,
      secretary: draft.secretary,
      attendees: draft.attendees.map((a) => ({ ...a })),
      discussions: draft.discussions.filter((d) => d.trim() !== ""),
      actionItems: draft.actionItems.map((it) => ({
        ...it,
        status: "Chưa bắt đầu",
      })),
    };

    const nextTemplates = [...customTemplates, newTemplate];
    setIsSaveTemplateModalOpen(false);
    await persistMeetings(meetings, nextTemplates, `Đã lưu mẫu "${name}"`);
  };

  const handleDeleteTemplate = async (templateId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = customTemplates.find((t) => t.id === templateId);
    if (!target) return;
    if (!window.confirm(`Xóa mẫu cuộc họp "${target.name}"?`)) return;
    const nextTemplates = customTemplates.filter((t) => t.id !== templateId);
    await persistMeetings(meetings, nextTemplates, `Đã xóa mẫu "${target.name}"`);
  };

  const handleSendMinutes = async () => {
    if (!draft) return;
    const nowIso = new Date().toISOString();
    const updatedMeeting: ProjectMeeting = {
      ...draft,
      endTime: extractEndTimeFromDateTime(draft.dateTime, draft.endTime),
      status: "sent",
      sentAt: nowIso,
      updatedAt: nowIso,
    };
    const exists = meetings.some((m) => m.id === updatedMeeting.id);
    const nextMeetings = exists
      ? meetings.map((m) => (m.id === updatedMeeting.id ? updatedMeeting : m))
      : [updatedMeeting, ...meetings];
    setDraft(updatedMeeting);
    await persistMeetings(nextMeetings, undefined, "Đã lưu & đánh dấu gửi biên bản");
    setCopiedSummary(false);
    setMomEmailResult(null);
    setIsSendModalOpen(true);
  };

  const handleSendMomViaSystemEmail = async () => {
    if (!draft) return;
    setSendingMomEmail(true);
    setMomEmailResult(null);
    try {
      const res = await fetch("/api/email/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventKey: "project_mom_report_sent",
          subject: `[Biên bản họp] ${draft.code} - ${draft.title} (${project.code})`,
          headline: `Biên bản họp dự án: ${draft.title}`,
          summary: buildPlainSummary(draft),
          details: [
            { label: "Số biên bản", value: draft.code },
            { label: "Dự án", value: `${project.code} - ${project.name}` },
            { label: "Thời gian", value: draft.dateTime || "—" },
            { label: "Địa điểm / Link", value: draft.location || "—" },
            { label: "Chủ trì / Thư ký", value: `${draft.chair || "—"} / ${draft.secretary || "—"}` },
            { label: "Số Action items", value: `${draft.actionItems.length} công việc` },
          ],
          actionPath: `/projects/${project.id}`,
          actionLabel: "Mở tab Họp dự án",
          relatedUserNames: [
            project.manager,
            draft.chair,
            draft.secretary,
            ...draft.attendees.map((a) => a.name),
            ...draft.actionItems.map((a) => a.owner),
          ].filter(Boolean),
          extraRecipients: matchedAttendeeEmails,
          origin: typeof window !== "undefined" ? window.location.origin : "",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMomEmailResult({
          success: true,
          message: `Đã gửi Biên bản họp từ techsupport@jprotech.vn tới ${data.recipients?.length || 0} người nhận.`,
        });
      } else {
        setMomEmailResult({
          success: false,
          message: data.reason || data.error || "Chưa gửi được email (kiểm tra cấu hình SMTP trong Setting).",
        });
      }
    } catch (err: unknown) {
      setMomEmailResult({
        success: false,
        message: err instanceof Error ? err.message : "Lỗi gửi email biên bản họp.",
      });
    } finally {
      setSendingMomEmail(false);
    }
  };

  const handlePrintPdf = () => {
    if (!draft) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const html = buildOfficialMomHtml(draft, project, origin);
    const printWin = window.open("", "_blank", "width=920,height=1000");
    if (!printWin) {
      alert("Trình duyệt đang chặn cửa sổ popup. Vui lòng cho phép popup để xuất PDF.");
      return;
    }
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  // Attendee handlers
  const handlePickStaffForAttendee = (staffName: string) => {
    const matched = staffList.find(
      (s) => s.ten_nhan_su?.toLowerCase().trim() === staffName.toLowerCase().trim()
    );
    if (matched) {
      setAttendeeForm({
        name: matched.ten_nhan_su,
        unit: matched.bo_phan ? `JProTech - ${matched.bo_phan}` : "JProTech",
        role: matched.chuc_vu || "Thành viên dự án",
      });
    } else {
      setAttendeeForm((prev) => ({ ...prev, name: staffName }));
    }
  };

  const handleCommitAttendee = () => {
    if (!draft || !attendeeForm.name.trim()) return;
    if (editingAttendeeId) {
      updateDraft((prev) => ({
        ...prev,
        attendees: prev.attendees.map((a) =>
          a.id === editingAttendeeId
            ? {
                ...a,
                name: attendeeForm.name.trim(),
                unit: attendeeForm.unit.trim(),
                role: attendeeForm.role.trim(),
              }
            : a
        ),
      }));
      setEditingAttendeeId(null);
    } else {
      const newAtt: ProjectMeetingAttendee = {
        id: `att-${Date.now()}`,
        name: attendeeForm.name.trim(),
        unit: attendeeForm.unit.trim() || "JProTech",
        role: attendeeForm.role.trim(),
      };
      updateDraft((prev) => ({
        ...prev,
        attendees: [...prev.attendees, newAtt],
      }));
    }
    setAttendeeForm({ name: "", unit: "JProTech", role: "" });
    setIsAddingAttendee(false);
  };

  const handleEditAttendee = (att: ProjectMeetingAttendee) => {
    setEditingAttendeeId(att.id);
    setAttendeeForm({
      name: att.name,
      unit: att.unit || "",
      role: att.role || "",
    });
    setIsAddingAttendee(true);
  };

  const handleRemoveAttendee = (attId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    updateDraft((prev) => ({
      ...prev,
      attendees: prev.attendees.filter((a) => a.id !== attId),
    }));
    if (editingAttendeeId === attId) {
      setEditingAttendeeId(null);
      setIsAddingAttendee(false);
    }
  };

  // Discussion handlers
  const handleDiscussionChange = (idx: number, val: string) => {
    updateDraft((prev) => {
      const next = [...prev.discussions];
      next[idx] = val;
      return { ...prev, discussions: next };
    });
  };

  const handleAddDiscussion = () => {
    updateDraft((prev) => ({
      ...prev,
      discussions: [...prev.discussions, ""],
    }));
  };

  const handleRemoveDiscussion = (idx: number) => {
    updateDraft((prev) => ({
      ...prev,
      discussions: prev.discussions.filter((_, i) => i !== idx),
    }));
  };

  // Action item handlers
  const handleAddActionItem = () => {
    const newItem: ProjectMeetingActionItem = {
      id: `act-${Date.now()}`,
      task: "",
      owner: "",
      collaborator: "",
      dueDate: "",
      status: "Chưa bắt đầu",
      notes: "",
    };
    updateDraft((prev) => ({
      ...prev,
      actionItems: [...prev.actionItems, newItem],
    }));
  };

  const handleUpdateActionItem = <K extends keyof ProjectMeetingActionItem>(
    idx: number,
    field: K,
    val: ProjectMeetingActionItem[K]
  ) => {
    updateDraft((prev) => {
      const next = [...prev.actionItems];
      next[idx] = { ...next[idx], [field]: val };
      return { ...prev, actionItems: next };
    });
  };

  const handleRemoveActionItem = (idx: number) => {
    updateDraft((prev) => ({
      ...prev,
      actionItems: prev.actionItems.filter((_, i) => i !== idx),
    }));
  };

  // Build plain-text MOM summary for Copy / Email
  const buildPlainSummary = (m: ProjectMeeting) => {
    const lines: string[] = [
      `BIÊN BẢN HỌP (MOM) - ${m.code}`,
      `Dự án: ${project.name} (${project.code})`,
      `Chủ đề: ${m.title}`,
      `Thời gian: ${m.dateTime}`,
      `Địa điểm: ${m.location}`,
      `Chủ trì: ${m.chair} | Thư ký: ${m.secretary}`,
      "",
      "THÀNH PHẦN THAM DỰ:",
      ...(m.attendees.length > 0
        ? m.attendees.map(
            (a, i) =>
              `${i + 1}. ${a.name}${a.role ? ` (${a.role})` : ""}${a.unit ? ` - ${a.unit}` : ""}`
          )
        : ["- (Chưa cập nhật)"]),
      "",
      "NỘI DUNG THẢO LUẬN:",
      ...(m.discussions.filter(Boolean).length > 0
        ? m.discussions.filter(Boolean).map((d, i) => `${i + 1}. ${d}`)
        : ["- (Chưa cập nhật)"]),
      "",
      "ACTION ITEMS:",
      ...(m.actionItems.length > 0
        ? m.actionItems.map(
            (it, i) =>
              `${i + 1}. ${it.task} | Phụ trách: ${it.owner || "—"} | Phối hợp: ${it.collaborator || "—"} | Hạn: ${it.dueDate || "—"} | Trạng thái: ${it.status}${it.notes ? ` | Ghi chú: ${it.notes}` : ""}`
          )
        : ["- (Không có)"]),
    ];
    return lines.join("\n");
  };

  const matchedAttendeeEmails = useMemo(() => {
    if (!draft) return [];
    const names = new Set<string>(
      [draft.chair, draft.secretary, ...draft.attendees.map((a) => a.name)]
        .map((n) => (n || "").toLowerCase().trim())
        .filter(Boolean)
    );

    const emails = new Set<string>();
    staffList.forEach((s) => {
      if (s.email && names.has((s.ten_nhan_su || "").toLowerCase().trim())) {
        emails.add(s.email.trim());
      }
    });
    return Array.from(emails);
  }, [draft, staffList]);

  return (
    <div className="flex flex-col lg:flex-row gap-3 items-stretch min-h-[calc(100vh-175px)] text-sm font-normal text-slate-800">
      {/* Shared datalist for quick staff autocomplete */}
      <datalist id="mom-staff-datalist">
        {staffList.map((s) => (
          <option key={s.id} value={s.ten_nhan_su}>
            {s.bo_phan ? `${s.ten_nhan_su} (${s.bo_phan})` : s.ten_nhan_su}
          </option>
        ))}
      </datalist>

      {/* LEFT SIDEBAR: DANH SÁCH CUỘC HỌP (+ MẪU ĐÃ LƯU NẾU CÓ) */}
      <nav
        aria-label="Danh sách cuộc họp"
        className="w-full lg:w-[238px] shrink-0 bg-white border border-slate-200/80 rounded-2xl p-3 shadow-xs flex flex-col gap-2"
      >
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-slate-800">Cuộc họp</h2>
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
            {meetings.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => handleCreateMeeting()}
          className="w-full h-9 px-3 rounded-xl bg-[#1f4fd1] hover:bg-[#163a9c] text-white text-sm font-medium flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
        >
          <Plus size={14} />
          <span>Tạo cuộc họp</span>
        </button>

        <div className="relative">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            aria-label="Tìm cuộc họp"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm cuộc họp…"
            className="w-full h-8 pl-8 pr-2.5 border border-slate-200 rounded-xl text-sm font-normal bg-white text-slate-800 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        {/* Meetings List */}
        <div className="flex-1 flex flex-col gap-1 overflow-y-auto pr-0.5 max-h-[520px]">
          {filteredMeetings.length === 0 ? (
            <div className="py-6 px-2.5 text-center text-sm text-slate-400 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              {searchQuery
                ? "Không tìm thấy cuộc họp."
                : "Chưa có biên bản họp nào."}
            </div>
          ) : (
            filteredMeetings.map((m) => {
              const isActive = m.id === selectedMeetingId;
              return (
                <div
                  key={m.id}
                  onClick={() => handleSelectMeeting(m)}
                  className={`group relative px-2.5 py-2 rounded-xl cursor-pointer transition ${
                    isActive
                      ? "bg-[#e3ebff] text-[#1b2230]"
                      : "hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate leading-snug">
                        {m.title || "(Chưa đặt chủ đề)"}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`text-xs font-normal truncate ${
                            isActive ? "text-[#414a5a]" : "text-slate-500"
                          }`}
                        >
                          {formatSidebarDateTime(m.dateTime)}
                        </span>
                        {m.status === "sent" && (
                          <span className="text-[11px] font-medium px-1.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                            Đã gửi
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteMeeting(m.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-red-100 text-slate-400 hover:text-red-600 transition cursor-pointer shrink-0"
                      title="Xóa cuộc họp"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* User-saved templates (only shown after user saves a template via "Lưu mẫu") */}
        {customTemplates.length > 0 && (
          <div className="pt-2.5 mt-1 border-t border-slate-200/80 flex flex-col gap-1">
            <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide px-1">
              Mẫu đã lưu ({customTemplates.length})
            </h2>
            <div className="flex flex-col gap-0.5 max-h-[160px] overflow-y-auto">
              {customTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  onClick={() => handleCreateMeeting(tpl)}
                  className="group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-slate-50 cursor-pointer transition"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-800 truncate">{tpl.name}</div>
                    <div className="text-xs text-slate-500 group-hover:text-[#1f4fd1] transition">
                      Dùng mẫu này →
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteTemplate(tpl.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition cursor-pointer shrink-0"
                    title="Xóa mẫu"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </nav>

      {/* RIGHT MAIN EDITOR AREA */}
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        {!draft ? (
          <div className="flex-1 bg-white border border-slate-200/80 rounded-2xl p-8 shadow-xs flex flex-col items-center justify-center text-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#1f4fd1]">
              <FileText size={26} />
            </div>
            <div className="space-y-1.5 max-w-md">
              <h3 className="text-base font-semibold text-slate-800">
                Biên bản họp dự án (MOM)
              </h3>
              <p className="text-sm text-slate-500 font-normal leading-relaxed">
                Quản lý biên bản họp, thành phần tham dự, nội dung thảo luận, action items và xuất PDF chuẩn mẫu Công ty Cổ phần Công nghệ JProTech.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCreateMeeting()}
              className="h-10 px-4 rounded-xl bg-[#1f4fd1] hover:bg-[#163a9c] text-white text-sm font-medium flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Plus size={15} />
              <span>Tạo cuộc họp đầu tiên</span>
            </button>
          </div>
        ) : (
          <>
            {/* COMPACT HEADER BAR */}
            <header className="bg-white border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-xs flex flex-wrap gap-2 items-center justify-between">
              <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                <h1 className="text-[17px] font-semibold tracking-tight leading-tight text-slate-900">
                  Biên bản họp (MOM)
                </h1>
                <input
                  type="text"
                  value={draft.code}
                  onChange={(e) => updateDraft((p) => ({ ...p, code: e.target.value }))}
                  title="Số biên bản"
                  className="w-44 h-7 px-2 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 bg-slate-50/70 focus:bg-white outline-none focus:border-blue-500"
                />
                {draft.status === "sent" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium text-xs">
                    <CheckCircle2 size={11} />
                    Đã gửi
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium text-xs">
                    <Clock size={11} />
                    {isSaving ? "Đang lưu..." : isDirty ? "Đang sửa..." : "Đã lưu"}
                  </span>
                )}
                {saveToast && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full animate-in fade-in duration-150">
                    <Check size={12} />
                    {saveToast}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsMetaCollapsed((prev) => !prev)}
                  className="h-8 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                  title={isMetaCollapsed ? "Hiện thông tin cuộc họp & thảo luận" : "Thu gọn phần trên để xem nhiều Action items hơn"}
                >
                  {isMetaCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                  <span>{isMetaCollapsed ? "Mở rộng TT" : "Thu gọn TT"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenSaveTemplateModal}
                  disabled={isSaving}
                  className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  <BookmarkPlus size={14} />
                  <span>Lưu mẫu</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPreviewModalOpen(true)}
                  className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium flex items-center gap-1.5 transition cursor-pointer"
                  title="Xem trước biên bản chuẩn JProTech & Xuất PDF"
                >
                  <FileDown size={14} />
                  <span>Xuất PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleSendMinutes}
                  disabled={isSaving}
                  className="h-8 px-3.5 rounded-xl border border-[#1f4fd1] bg-[#1f4fd1] hover:bg-[#163a9c] text-white text-sm font-medium flex items-center gap-1.5 transition cursor-pointer shadow-xs disabled:opacity-50"
                >
                  <Send size={13} />
                  <span>Gửi biên bản</span>
                </button>
              </div>
            </header>

            {/* COLLAPSIBLE TOP METADATA BLOCKS */}
            {!isMetaCollapsed && (
              <>
                {/* SECTION 1: THÔNG TIN CUỘC HỌP (COMPACT 1-CARD GRID) */}
                <section className="bg-white border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-2">
                    <div className="sm:col-span-2 xl:col-span-4 flex flex-col gap-0.5">
                      <label className="text-xs font-medium text-slate-500">Chủ đề</label>
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
                        placeholder="VD: Họp định kỳ cập nhật tiến độ"
                        className="h-8 w-full border border-slate-200 rounded-lg px-2.5 text-sm font-normal text-slate-800 bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>

                    <div className="xl:col-span-2 flex flex-col gap-0.5">
                      <label className="text-xs font-medium text-slate-500">Ngày, giờ</label>
                      <input
                        type="text"
                        value={draft.dateTime}
                        onChange={(e) => updateDraft((p) => ({ ...p, dateTime: e.target.value }))}
                        placeholder="17/12/2026, 09:00 – 10:00"
                        className="h-8 w-full border border-slate-200 rounded-lg px-2.5 text-sm font-normal text-slate-800 bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>

                    <div className="xl:col-span-2 flex flex-col gap-0.5">
                      <label className="text-xs font-medium text-slate-500">Địa điểm / Link</label>
                      <input
                        type="text"
                        value={draft.location}
                        onChange={(e) => updateDraft((p) => ({ ...p, location: e.target.value }))}
                        placeholder="Phòng họp A / Online"
                        className="h-8 w-full border border-slate-200 rounded-lg px-2.5 text-sm font-normal text-slate-800 bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>

                    <div className="xl:col-span-2 flex flex-col gap-0.5">
                      <label className="text-xs font-medium text-slate-500">Chủ trì</label>
                      <input
                        type="text"
                        list="mom-staff-datalist"
                        value={draft.chair}
                        onChange={(e) => updateDraft((p) => ({ ...p, chair: e.target.value }))}
                        placeholder="Tên chủ trì"
                        className="h-8 w-full border border-slate-200 rounded-lg px-2.5 text-sm font-normal text-slate-800 bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>

                    <div className="xl:col-span-2 flex flex-col gap-0.5">
                      <label className="text-xs font-medium text-slate-500">Thư ký</label>
                      <input
                        type="text"
                        list="mom-staff-datalist"
                        value={draft.secretary}
                        onChange={(e) => updateDraft((p) => ({ ...p, secretary: e.target.value }))}
                        placeholder="Tên thư ký"
                        className="h-8 w-full border border-slate-200 rounded-lg px-2.5 text-sm font-normal text-slate-800 bg-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                  </div>
                </section>

                {/* SECTION 2 & 3 SIDE-BY-SIDE: THÀNH PHẦN THAM DỰ + NỘI DUNG THẢO LUẬN */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-2">
                  {/* THÀNH PHẦN THAM DỰ */}
                  <section className="xl:col-span-5 bg-white border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-slate-800">
                        Thành phần tham dự
                        <span className="ml-1.5 text-xs font-normal text-slate-400">
                          ({draft.attendees.length})
                        </span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAttendeeId(null);
                          setAttendeeForm({ name: "", unit: "JProTech", role: "" });
                          setIsAddingAttendee((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1 border border-slate-200 hover:border-[#1f4fd1] hover:text-[#1f4fd1] rounded-lg px-2 py-0.5 text-xs font-medium text-slate-600 transition cursor-pointer"
                      >
                        <Plus size={12} />
                        <span>Thêm</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 max-h-[84px] overflow-y-auto">
                      {draft.attendees.length === 0 ? (
                        <span className="text-xs text-slate-400">Chưa có thành phần tham dự</span>
                      ) : (
                        draft.attendees.map((att) => (
                          <span
                            key={att.id}
                            onClick={() => handleEditAttendee(att)}
                            title={`Đơn vị: ${att.unit || "—"} • Vai trò: ${att.role || "—"} (Bấm để sửa)`}
                            className={`inline-flex items-center gap-1 border rounded-full px-2.5 py-0.5 text-xs cursor-pointer transition ${
                              editingAttendeeId === att.id
                                ? "border-[#1f4fd1] bg-blue-50 text-[#1f4fd1] font-medium"
                                : "border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50 text-slate-800 font-normal"
                            }`}
                          >
                            <span>
                              {att.name}
                              {att.role ? ` (${att.role})` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => handleRemoveAttendee(att.id, e)}
                              className="text-slate-400 hover:text-red-500 transition cursor-pointer"
                              title="Xóa người tham dự"
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))
                      )}
                    </div>

                    {isAddingAttendee && (
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-end animate-in fade-in duration-150">
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                            Họ tên *
                          </label>
                          <input
                            type="text"
                            list="mom-staff-datalist"
                            value={attendeeForm.name}
                            onChange={(e) => handlePickStaffForAttendee(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleCommitAttendee();
                              }
                            }}
                            placeholder="Chọn / nhập tên"
                            className="w-full h-8 px-2 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:border-blue-500"
                            autoFocus
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                            Đơn vị
                          </label>
                          <input
                            type="text"
                            value={attendeeForm.unit}
                            onChange={(e) =>
                              setAttendeeForm((p) => ({ ...p, unit: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleCommitAttendee();
                              }
                            }}
                            placeholder="Đơn vị"
                            className="w-full h-8 px-2 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                            Vai trò
                          </label>
                          <input
                            type="text"
                            value={attendeeForm.role}
                            onChange={(e) =>
                              setAttendeeForm((p) => ({ ...p, role: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleCommitAttendee();
                              }
                            }}
                            placeholder="Vai trò"
                            className="w-full h-8 px-2 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="sm:col-span-2 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleCommitAttendee}
                            className="flex-1 h-8 px-2 rounded-lg bg-[#1f4fd1] hover:bg-[#163a9c] text-white text-xs font-medium transition cursor-pointer"
                          >
                            {editingAttendeeId ? "Lưu" : "Thêm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingAttendee(false);
                              setEditingAttendeeId(null);
                            }}
                            className="h-8 w-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 flex items-center justify-center transition cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* NỘI DUNG THẢO LUẬN */}
                  <section className="xl:col-span-7 bg-white border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-slate-800">Nội dung thảo luận</h2>
                      <button
                        type="button"
                        onClick={handleAddDiscussion}
                        className="inline-flex items-center gap-1 border border-slate-200 hover:border-[#1f4fd1] hover:text-[#1f4fd1] rounded-lg px-2 py-0.5 text-xs font-medium text-slate-600 transition cursor-pointer"
                      >
                        <Plus size={12} />
                        <span>Thêm nội dung</span>
                      </button>
                    </div>

                    <div className="space-y-1 max-h-[100px] overflow-y-auto pr-0.5">
                      {draft.discussions.map((line, idx) => (
                        <div key={idx} className="group flex items-center gap-1.5">
                          <span className="text-xs font-medium text-slate-500 w-5 text-right shrink-0 select-none">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            value={line}
                            onChange={(e) => handleDiscussionChange(idx, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddDiscussion();
                              }
                            }}
                            placeholder="Nhập nội dung thảo luận (nhấn Enter để thêm dòng)..."
                            className="flex-1 h-7 px-2 border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-white rounded-lg text-sm font-normal text-slate-800 bg-slate-50/40 outline-none transition"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveDiscussion(idx)}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition cursor-pointer shrink-0"
                            title="Xóa dòng nội dung"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </>
            )}

            {/* SECTION 4: ACTION ITEMS (PRIMARY EXPANDED AREA) */}
            <section className="flex-1 bg-white border border-slate-200/80 rounded-2xl px-4 py-3 shadow-xs flex flex-col gap-2.5 min-h-[380px]">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-sm font-semibold text-slate-800">Action items</h2>
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {draft.actionItems.length} công việc
                  </span>
                  <button
                    type="button"
                    onClick={handleAddActionItem}
                    className="h-7 px-2.5 rounded-lg bg-[#1f4fd1] hover:bg-[#163a9c] text-white text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer shadow-2xs"
                  >
                    <Plus size={13} />
                    <span>Thêm công việc</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <label className="text-xs font-normal">Giờ kết thúc (PDF):</label>
                  <input
                    type="text"
                    value={draft.endTime || extractEndTimeFromDateTime(draft.dateTime)}
                    onChange={(e) => updateDraft((p) => ({ ...p, endTime: e.target.value }))}
                    placeholder="10:00"
                    className="w-16 h-7 px-2 border border-slate-200 rounded-lg text-xs text-center text-slate-700 bg-slate-50/70 focus:bg-white outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[820px] border-collapse text-sm">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-700 text-sm font-medium">
                      <th className="py-2 px-2.5 text-left w-10">#</th>
                      <th className="py-2 px-2.5 text-left w-[34%]">Công việc</th>
                      <th className="py-2 px-2.5 text-left w-[13%]">Phụ trách</th>
                      <th className="py-2 px-2.5 text-left w-[11%]">Phối hợp</th>
                      <th className="py-2 px-2.5 text-left w-[78px]">Hạn</th>
                      <th className="py-2 px-2.5 text-left w-[130px]">Trạng thái</th>
                      <th className="py-2 px-2.5 text-left">Ghi chú</th>
                      <th className="py-2 px-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700 text-sm font-normal">
                    {draft.actionItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-10 text-center text-sm text-slate-400 font-normal"
                        >
                          Chưa có action item nào. Bấm &quot;+ Thêm công việc&quot; để bắt đầu.
                        </td>
                      </tr>
                    ) : (
                      draft.actionItems.map((item, idx) => (
                        <tr
                          key={item.id || idx}
                          className="group hover:bg-slate-50/70 transition"
                        >
                          <td className="py-2 px-2.5 text-slate-500 font-mono text-xs align-top">{idx + 1}</td>
                          <td className="py-1 px-1 align-top">
                            <AutoResizeTextarea
                              value={item.task}
                              onChange={(val) =>
                                handleUpdateActionItem(idx, "task", val)
                              }
                              placeholder="Nhập tên công việc (Enter để xuống dòng)..."
                              className="w-full min-h-[32px] py-1.5 px-2 border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-white rounded-lg text-sm font-normal text-slate-800 bg-transparent outline-none resize-none overflow-hidden leading-snug whitespace-pre-wrap break-words block"
                            />
                          </td>
                          <td className="py-1 px-1 align-top">
                            <input
                              type="text"
                              list="mom-staff-datalist"
                              value={item.owner}
                              onChange={(e) =>
                                handleUpdateActionItem(idx, "owner", e.target.value)
                              }
                              placeholder="Phụ trách..."
                              className="w-full h-8 px-2 border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-white rounded-lg text-sm font-normal text-slate-800 bg-transparent outline-none"
                            />
                          </td>
                          <td className="py-1 px-1 align-top">
                            <input
                              type="text"
                              list="mom-staff-datalist"
                              value={item.collaborator || ""}
                              onChange={(e) =>
                                handleUpdateActionItem(idx, "collaborator", e.target.value)
                              }
                              placeholder="Phối hợp..."
                              className="w-full h-8 px-2 border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-white rounded-lg text-sm font-normal text-slate-800 bg-transparent outline-none"
                            />
                          </td>
                          <td className="py-1 px-1 align-top">
                            <input
                              type="text"
                              value={item.dueDate || ""}
                              onChange={(e) =>
                                handleUpdateActionItem(idx, "dueDate", e.target.value)
                              }
                              placeholder="dd/mm"
                              className="w-full h-8 px-2 border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-white rounded-lg text-sm font-normal text-slate-800 bg-transparent outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-1.5 align-top">
                            <select
                              value={item.status}
                              onChange={(e) =>
                                handleUpdateActionItem(
                                  idx,
                                  "status",
                                  e.target.value as ProjectMeetingActionItem["status"]
                                )
                              }
                              className={`px-2.5 py-1 rounded-full text-xs font-medium border outline-none cursor-pointer transition ${getActionStatusPillClass(
                                item.status
                              )}`}
                            >
                              {ACTION_STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st} className="bg-white text-slate-800">
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1 px-1 align-top">
                            <AutoResizeTextarea
                              value={item.notes || ""}
                              onChange={(val) =>
                                handleUpdateActionItem(idx, "notes", val)
                              }
                              placeholder="Ghi chú (Enter để xuống dòng)..."
                              className="w-full min-h-[32px] py-1.5 px-2 border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-white rounded-lg text-sm font-normal text-slate-700 bg-transparent outline-none resize-none overflow-hidden leading-snug whitespace-pre-wrap break-words block"
                            />
                          </td>
                          <td className="py-1.5 px-1.5 text-right align-top">
                            <button
                              type="button"
                              onClick={() => handleRemoveActionItem(idx)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition cursor-pointer"
                              title="Xóa công việc"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>

      {/* MODAL: LƯU MẪU */}
      {isSaveTemplateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-800">
                Lưu cuộc họp hiện tại làm mẫu
              </h3>
              <button
                type="button"
                onClick={() => setIsSaveTemplateModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tên mẫu cuộc họp <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={templateNameInput}
                  onChange={(e) => setTemplateNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && templateNameInput.trim()) {
                      handleConfirmSaveTemplate();
                    }
                  }}
                  placeholder="VD: Họp định kỳ tuần, Họp nghiệm thu..."
                  className="w-full h-9 px-3 border border-slate-200 rounded-xl text-sm font-normal outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  autoFocus
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsSaveTemplateModalOpen(false)}
                  className="h-9 px-3.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSaveTemplate}
                  disabled={!templateNameInput.trim()}
                  className="h-9 px-4 rounded-xl bg-[#1f4fd1] hover:bg-[#163a9c] text-white text-sm font-medium cursor-pointer disabled:opacity-40"
                >
                  Lưu mẫu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: XEM TRƯỚC MẪU BIÊN BẢN CHUẨN JPROTECH & XUẤT PDF */}
      {isPreviewModalOpen && draft && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-100 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-[880px] max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-white border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-2">
                <Eye size={16} className="text-[#1f4fd1]" />
                <h3 className="text-sm font-semibold text-slate-800">
                  Xem trước Mẫu Biên Bản Họp — {draft.code}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="h-9 px-4 rounded-xl bg-[#1f4fd1] hover:bg-[#163a9c] text-white text-sm font-medium flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <Printer size={14} />
                  <span>In / Xuất PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPreviewModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 flex justify-center">
              <div
                style={{
                  width: "794px",
                  minHeight: "1060px",
                  boxSizing: "border-box",
                  padding: "44px 48px",
                  background: "#fff",
                  color: "#111",
                  fontFamily: "'Times New Roman', Times, serif",
                  fontSize: "14px",
                  lineHeight: 1.45,
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
                className="shadow-md border border-slate-200 shrink-0"
              >
                <img
                  src="/jpt-mom-header.png"
                  alt="Công ty Cổ phần Công nghệ JProTech"
                  style={{ display: "block", width: "100%", height: "auto" }}
                />
                <div style={{ textAlign: "right", fontSize: "12px" }}>
                  Số: {draft.code || "—"}
                </div>
                <h1
                  style={{
                    margin: "8px 0 0",
                    fontSize: "22px",
                    textAlign: "center",
                    fontWeight: 700,
                  }}
                >
                  BIÊN BẢN HỌP
                </h1>
                <div style={{ textAlign: "center" }}>
                  Dự án: {project.name || project.code}
                </div>

                <h2 style={{ margin: "8px 0 0", fontSize: "15px", fontWeight: 700 }}>
                  1. Thông tin cuộc họp
                </h2>
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                  <colgroup>
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "35%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "35%" }} />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        <b>Chủ đề</b>
                      </td>
                      <td colSpan={3} style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        {draft.title}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        <b>Thời gian</b>
                      </td>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        {draft.dateTime}
                      </td>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        <b>Địa điểm</b>
                      </td>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        {draft.location}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        <b>Chủ trì</b>
                      </td>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        {draft.chair}
                      </td>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        <b>Thư ký</b>
                      </td>
                      <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                        {draft.secretary}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <h2 style={{ margin: "8px 0 0", fontSize: "15px", fontWeight: 700 }}>
                  2. Thành phần tham dự
                </h2>
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                  <colgroup>
                    <col style={{ width: "8%" }} />
                    <col style={{ width: "27%" }} />
                    <col style={{ width: "30%" }} />
                    <col style={{ width: "35%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        STT
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Họ tên
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Đơn vị
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Vai trò
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.attendees.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          style={{
                            border: "1px solid #888",
                            padding: "6px",
                            textAlign: "center",
                            color: "#666",
                            fontStyle: "italic",
                          }}
                        >
                          (Chưa cập nhật thành phần tham dự)
                        </td>
                      </tr>
                    ) : (
                      draft.attendees.map((att, idx) => (
                        <tr key={att.id || idx}>
                          <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                            {idx + 1}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                            {att.name}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                            {att.unit || ""}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px" }}>
                            {att.role || ""}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>

                <h2 style={{ margin: "8px 0 0", fontSize: "15px", fontWeight: 700 }}>
                  3. Nội dung thảo luận
                </h2>
                {draft.discussions.filter(Boolean).length > 0 ? (
                  <ol style={{ margin: 0, paddingLeft: "20px" }}>
                    {draft.discussions.filter(Boolean).map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ol>
                ) : (
                  <p style={{ margin: 0, color: "#666", fontStyle: "italic" }}>
                    (Chưa có nội dung thảo luận)
                  </p>
                )}

                <h2 style={{ margin: "8px 0 0", fontSize: "15px", fontWeight: 700 }}>
                  4. Action items
                </h2>
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
                  <colgroup>
                    <col style={{ width: "8%" }} />
                    <col style={{ width: "32%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "21%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        STT
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Công việc
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Phụ trách
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Phối hợp
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Hạn
                      </th>
                      <th style={{ border: "1px solid #888", padding: "4px 6px", textAlign: "left" }}>
                        Ghi chú
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.actionItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          style={{
                            border: "1px solid #888",
                            padding: "6px",
                            textAlign: "center",
                            color: "#666",
                            fontStyle: "italic",
                          }}
                        >
                          (Không có công việc phát sinh)
                        </td>
                      </tr>
                    ) : (
                      draft.actionItems.map((it, idx) => (
                        <tr key={it.id || idx}>
                          <td style={{ border: "1px solid #888", padding: "4px 6px", verticalAlign: "top" }}>
                            {idx + 1}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px", whiteSpace: "pre-wrap", wordBreak: "break-word", verticalAlign: "top" }}>
                            {it.task}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px", verticalAlign: "top" }}>
                            {it.owner}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px", verticalAlign: "top" }}>
                            {it.collaborator || ""}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px", verticalAlign: "top" }}>
                            {it.dueDate || ""}
                          </td>
                          <td style={{ border: "1px solid #888", padding: "4px 6px", whiteSpace: "pre-wrap", wordBreak: "break-word", verticalAlign: "top" }}>
                            {it.notes || ""}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>

                <p style={{ margin: "6px 0 0" }}>
                  Cuộc họp kết thúc lúc{" "}
                  {extractEndTimeFromDateTime(draft.dateTime, draft.endTime)} cùng ngày.
                </p>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    textAlign: "center",
                    marginTop: "16px",
                    minHeight: "110px",
                  }}
                >
                  <div>
                    <b>Thư ký</b>
                    <div style={{ marginTop: "68px", fontWeight: 700 }}>{draft.secretary}</div>
                  </div>
                  <div>
                    <b>Chủ trì</b>
                    <div style={{ marginTop: "68px", fontWeight: 700 }}>{draft.chair}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GỬI BIÊN BẢN */}
      {isSendModalOpen && draft && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-800">
                  Biên bản họp đã được lưu & đánh dấu đã gửi
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSendModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div className="font-semibold text-slate-800">
                  {draft.code} — {draft.title}
                </div>
                <div className="text-xs text-slate-500">
                  {draft.dateTime} · {draft.location}
                </div>
                {matchedAttendeeEmails.length > 0 && (
                  <div className="text-xs text-slate-600 pt-1">
                    Email thành phần tham dự khớp trong hệ thống:{" "}
                    <span className="font-mono text-blue-700">
                      {matchedAttendeeEmails.join(", ")}
                    </span>
                  </div>
                )}
                {momEmailResult && (
                  <div
                    className={`mt-2 p-2.5 rounded-lg text-xs border ${
                      momEmailResult.success
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-red-50 border-red-200 text-red-700"
                    }`}
                  >
                    {momEmailResult.message}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(buildPlainSummary(draft));
                    setCopiedSummary(true);
                  }}
                  className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  {copiedSummary ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  <span>{copiedSummary ? "Đã sao chép" : "Sao chép"}</span>
                </button>

                <a
                  href={`mailto:${encodeURIComponent(
                    matchedAttendeeEmails.join(",")
                  )}?subject=${encodeURIComponent(
                    `[Biên bản họp] ${draft.code} - ${draft.title}`
                  )}&body=${encodeURIComponent(buildPlainSummary(draft))}`}
                  className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Mail size={14} />
                  <span>Ứng dụng Mail</span>
                </a>

                <button
                  type="button"
                  onClick={handleSendMomViaSystemEmail}
                  disabled={sendingMomEmail}
                  className="flex-1 h-9 px-3 rounded-xl bg-[#1f4fd1] hover:bg-[#163a9c] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Send size={14} />
                  <span>{sendingMomEmail ? "Đang gửi..." : "Gửi qua Email hệ thống"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsSendModalOpen(false);
                    setIsPreviewModalOpen(true);
                  }}
                  className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <FileDown size={14} />
                  <span>Xuất PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
