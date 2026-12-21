import { supabase, Ticket, TicketUpdate } from '@/lib/supabase'
import { withCache, invalidateCache } from '@/lib/cache'
import { triggerEmailNotification } from '@/lib/email-config'

// Generate next ticket ID — format: TK-YYYYMMDD-NNN
export async function generateNextTicketId(): Promise<string> {
  // Today's date string e.g. "20260623"
  const today = new Date()
  const dateStr = today.getFullYear().toString()
    + String(today.getMonth() + 1).padStart(2, '0')
    + String(today.getDate()).padStart(2, '0')

  const prefix = `TK-${dateStr}-`

  // Find highest sequence number for today
  const { data, error } = await supabase
    .from('tickets')
    .select('ticket_id')
    .like('ticket_id', `${prefix}%`)
    .order('ticket_id', { ascending: false })
    .limit(1)

  if (error) {
    console.error('Error fetching last ticket:', error)
    return `${prefix}001`
  }

  if (!data || data.length === 0) return `${prefix}001`

  // Extract sequence number from last ticket ID and increment
  const lastSeq = data[0].ticket_id.split('-').pop() || '000'
  const nextSeq = String(parseInt(lastSeq, 10) + 1).padStart(3, '0')
  return `${prefix}${nextSeq}`
}

// Generate next Portal request ticket ID — format: CR-YYYYMMDD-NNN
export async function generateNextPortalTicketId(): Promise<string> {
  const today = new Date()
  const dateStr = today.getFullYear().toString()
    + String(today.getMonth() + 1).padStart(2, '0')
    + String(today.getDate()).padStart(2, '0')

  const prefix = `CR-${dateStr}-`
  const fallbackPrefix = `TH-${dateStr}-`

  // Find highest sequence number for today starting with CR-YYYYMMDD- or TH-YYYYMMDD-
  const { data, error } = await supabase
    .from('tickets')
    .select('ticket_id')
    .or(`ticket_id.like.${prefix}%,ticket_id.like.${fallbackPrefix}%`)
    .order('ticket_id', { ascending: false })
    .limit(1)

  if (error) {
    console.error('Error fetching last portal ticket:', error)
    return `${prefix}001`
  }

  if (!data || data.length === 0) return `${prefix}001`

  // Extract sequence number from last ticket ID and increment
  const lastSeq = data[0].ticket_id.split('-').pop() || '000'
  const nextSeq = String(parseInt(lastSeq, 10) + 1).padStart(3, '0')
  return `${prefix}${nextSeq}`
}


// Helper to get SLA duration based on priority level
export function getDefaultSlaDuration(priority?: string): string {
  const p = (priority || '').toLowerCase();
  if (p.includes('l1') || p.includes('critical')) return '2h';
  if (p.includes('l2') || p.includes('major') || p.includes('high')) return '4h';
  if (p.includes('l3') || p.includes('minor') || p.includes('medium')) return '24h';
  if (p.includes('l4') || p.includes('warning') || p.includes('low')) return '48h';
  return '24h';
}

// Create new ticket
export async function createTicket(formData: any): Promise<{ success: boolean; ticketId?: string; dbId?: string; error?: string }> {
  try {
    const ticketId = await generateNextTicketId()

    // Determine creator name from formData or active user session
    let creatorName = formData.creatorName || formData.creator_name || null;
    if (!creatorName && typeof window !== 'undefined') {
      try {
        const authSession = localStorage.getItem('jpt_auth_session');
        if (authSession) {
          const parsed = JSON.parse(authSession);
          if (parsed?.name) {
            creatorName = parsed.name;
          }
        }
      } catch {}
    }

    const nowIso = new Date().toISOString();
    const startTime = formData.startTime || formData.start_time || nowIso;
    const requestTime = formData.requestTime || formData.request_time || nowIso;
    const slaTime = formData.slaTime || formData.sla_time || getDefaultSlaDuration(formData.priority);

    const requestCode = formData.requestCode || formData.request_code || formData.requestId || formData.request_id || null;
    let finalRemark = formData.remark || null;
    if (requestCode && (!finalRemark || !finalRemark.includes(requestCode))) {
      finalRemark = finalRemark ? `${finalRemark} | [Mã yêu cầu: ${requestCode}]` : `[Mã yêu cầu: ${requestCode}]`;
    }

    const insertPayload: any = {
      ticket_id:      ticketId,
      title:          formData.title,
      description:    formData.description,
      customer_id:    formData.customerId    || null,
      customer_name:  formData.customerName  || null,
      contract_id:    formData.contractId    || null,
      contract_no:    formData.contractNo    || null,
      project_id:     formData.projectId     || formData.project_id || null,
      request_code:   requestCode,
      tt_type:        formData.ttType        || null,
      contract_scope: formData.contractScope || formData.contract_scope || 'In scope',
      category:       formData.category      || null,
      priority:       formData.priority      || null,
      creator_name:   creatorName,
      assigned:       Array.isArray(formData.assigned) ? formData.assigned.join(', ') : (formData.assigned || null),
      following:      Array.isArray(formData.following) ? formData.following.join(', ') : (formData.following || null),
      tt_status:      formData.ttStatus      || 'In progress',
      sla_status:     formData.slaStatus     || 'Under SLA',
      sla_time:       slaTime,
      request_time:   requestTime,
      start_time:     startTime,
      end_time:       formData.endTime       || null,
      tt_close_time:  formData.closeTime     || null,
      hold_time:      formData.holdTime      || null,
      hold_reason:    formData.holdReason    || null,
      remark:         finalRemark,
      document_link:  formData.documentLink  || null,
      progress:       formData.progress      || null,
      unhold_time:    formData.unholdTime    || null,
      onsite:         formData.onsite        || null,
      runbook:        formData.runbook       || null,
      created_at:     nowIso,
      updated_at:     nowIso,
    };

    const { data, error } = await safeTicketInsert(insertPayload);

    if (error) {
      console.error('Error creating ticket:', error)
      return { success: false, error: error.message || String(error) }
    }

    invalidateCache('tickets')
    invalidateCache('requests')
    invalidateCache('dashboard')
    invalidateCache('sidebar')
    invalidateCache('portal_tickets')
    invalidateCache('maintenance')
    const dbId = data?.[0]?.id || ''
    if (requestCode || insertPayload.request_code) {
      try {
        await syncTicketToRequest(dbId || ticketId, {
          ttStatus: insertPayload.tt_status || 'In progress',
          endTime: insertPayload.end_time,
          closeTime: insertPayload.tt_close_time || insertPayload.close_time,
          startTime: insertPayload.start_time,
          title: insertPayload.title,
          ttType: insertPayload.tt_type,
          category: insertPayload.category,
        });
      } catch (syncErr) {
        console.warn('createTicket syncTicketToRequest warning:', syncErr);
      }
    }
    return { success: true, ticketId, dbId }
  } catch (error) {
    console.error('Error creating ticket:', error)
    return { success: false, error: String(error) }
  }
}

/**
 * Safely inserts a ticket into Supabase, automatically retrying and removing any columns
 * that do not exist in the database schema cache.
 */
export async function safeTicketInsert(payload: any): Promise<{ data: any; error: any }> {
  let insertPayload = { ...payload };
  for (let attempt = 0; attempt < 10; attempt++) {
    const { data, error } = await supabase
      .from('tickets')
      .insert([insertPayload])
      .select();

    if (!error) {
      invalidateCache('tickets');
      invalidateCache('requests');
      invalidateCache('dashboard');
      invalidateCache('sidebar');
      invalidateCache('portal_tickets');
      invalidateCache('maintenance');

      const row = Array.isArray(data) ? data[0] : data;
      const tCode = String(row?.ticket_id || "");
      const isMaintenanceTicket =
        String(row?.tt_type || "").toLowerCase() === "maintenance" ||
        tCode.toUpperCase().startsWith("BTR-");

      if (!isMaintenanceTicket && row && typeof insertPayload.assigned === "string" && insertPayload.assigned.trim()) {
        triggerEmailNotification({
          eventKey: "ticket_assigned",
          subject: `[JPT Ticket Assign] ${tCode} - ${row.title || "Phân công xử lý Ticket"}`,
          headline: `Ticket ${tCode} đã được phân công xử lý`,
          summary: `Bạn vừa được gán xử lý Ticket ${tCode}. Vui lòng kiểm tra thông tin và tiến hành khắc phục đúng cam kết SLA.`,
          details: [
            { label: "Mã Ticket", value: tCode || "—" },
            { label: "Tiêu đề", value: row.title || "—" },
            { label: "Người được Assign", value: insertPayload.assigned },
            { label: "Mức ưu tiên / SLA", value: `${row.priority || "—"} (${row.sla_time || row.sla || "—"})` },
          ],
          actionPath: `/tickets/${row.id}`,
          actionLabel: "Mở chi tiết Ticket",
          relatedUserNames: [insertPayload.assigned, insertPayload.following].filter(Boolean) as string[],
          relatedCustomerId: row.customer_id,
        });
      }

      return { data, error: null };
    }

    const match = error.message?.match(/Could not find the '([^']+)' column/) ||
                  error.message?.match(/column "([^"]+)" of relation/) ||
                  error.message?.match(/column '([^']+)' does not exist/);

    if (match && match[1] && insertPayload.hasOwnProperty(match[1])) {
      console.warn(`[Supabase Schema] Column '${match[1]}' not in tickets schema cache. Removing and retrying...`);
      delete insertPayload[match[1]];
      continue;
    }

    return { data, error };
  }
  return { data: null, error: { message: 'Quá số lần thử insert ticket' } };
}

/**
 * Safely updates a ticket in Supabase, automatically retrying and removing any columns
 * that do not exist in the database schema cache.
 */
export async function safeTicketUpdate(dbId: string, payload: any): Promise<{ data: any; error: any }> {
  let updatePayload = { ...payload };
  for (let attempt = 0; attempt < 10; attempt++) {
    const { data, error } = await supabase
      .from('tickets')
      .update(updatePayload)
      .eq('id', dbId)
      .select();

    if (!error) {
      if (updatePayload.tt_status || updatePayload.end_time || updatePayload.tt_close_time || updatePayload.close_time || updatePayload.title) {
        try {
          await syncTicketToRequest(dbId, {
            ttStatus: updatePayload.tt_status,
            endTime: updatePayload.end_time || updatePayload.tt_close_time || updatePayload.close_time,
            closeTime: updatePayload.close_time || updatePayload.tt_close_time,
            startTime: updatePayload.start_time,
            title: updatePayload.title,
            ttType: updatePayload.tt_type,
            category: updatePayload.category,
          });
        } catch (syncErr) {
          console.warn('safeTicketUpdate syncTicketToRequest warning:', syncErr);
        }
      }
      invalidateCache('tickets');
      invalidateCache('requests');
      invalidateCache('dashboard');
      invalidateCache('sidebar');
      invalidateCache('portal_tickets');
      invalidateCache('maintenance');

      const row = Array.isArray(data) ? data[0] : data;
      const tCode = String(row?.ticket_id || "");
      const isMaintenanceTicket =
        String(row?.tt_type || "").toLowerCase() === "maintenance" ||
        tCode.toUpperCase().startsWith("BTR-");

      if (!isMaintenanceTicket && row) {
        if (typeof updatePayload.assigned === "string" && updatePayload.assigned.trim()) {
          triggerEmailNotification({
            eventKey: "ticket_assigned",
            subject: `[JPT Ticket Assign] ${tCode} - ${row.title || "Phân công xử lý Ticket"}`,
            headline: `Ticket ${tCode} đã được phân công xử lý`,
            summary: `Bạn vừa được gán xử lý Ticket ${tCode}. Vui lòng kiểm tra thông tin và tiến hành khắc phục đúng cam kết SLA.`,
            details: [
              { label: "Mã Ticket", value: tCode || "—" },
              { label: "Tiêu đề", value: row.title || "—" },
              { label: "Người được Assign", value: updatePayload.assigned },
              { label: "Người theo dõi", value: updatePayload.following || row.following || "—" },
              { label: "Mức ưu tiên / SLA", value: `${row.priority || "—"} (${row.sla_time || row.sla || "—"})` },
              { label: "Trạng thái", value: row.tt_status || "In progress" },
            ],
            actionPath: `/tickets/${row.id}`,
            actionLabel: "Mở chi tiết Ticket",
            relatedUserNames: [updatePayload.assigned, updatePayload.following].filter(Boolean) as string[],
            relatedCustomerId: row.customer_id,
          });
        } else if (updatePayload.tt_status) {
          triggerEmailNotification({
            eventKey: "ticket_status_updated",
            subject: `[JPT Cập nhật Ticket] ${tCode} → ${updatePayload.tt_status}`,
            headline: `Ticket ${tCode} đã cập nhật trạng thái: ${updatePayload.tt_status}`,
            summary: `Tiến trình xử lý của Ticket ${tCode} vừa được cập nhật trên hệ thống.`,
            details: [
              { label: "Mã Ticket", value: tCode || "—" },
              { label: "Tiêu đề", value: row.title || "—" },
              { label: "Trạng thái mới", value: String(updatePayload.tt_status) },
              { label: "Bước hiện tại", value: String(updatePayload.progress || row.progress || "—") },
              { label: "Kỹ sư phụ trách", value: row.assigned || "—" },
            ],
            actionPath: `/tickets/${row.id}`,
            actionLabel: "Xem chi tiết Ticket",
            relatedUserNames: [row.assigned, row.following, row.creator_name].filter(Boolean) as string[],
            relatedCustomerId: row.customer_id,
          });
        }
      }

      return { data, error: null };
    }

    const match = error.message?.match(/Could not find the '([^']+)' column/) ||
                  error.message?.match(/column "([^"]+)" of relation/) ||
                  error.message?.match(/column '([^']+)' does not exist/);

    if (match && match[1] && updatePayload.hasOwnProperty(match[1])) {
      console.warn(`[Supabase Schema] Column '${match[1]}' not in tickets schema cache. Removing and retrying...`);
      delete updatePayload[match[1]];
      continue;
    }

    return { data, error };
  }
  return { data: null, error: { message: 'Quá số lần thử update ticket' } };
}

// Helper to extract request code from a ticket across various storage formats
export function getTicketRequestCode(ticket: any): string {
  if (!ticket) return "";
  if (ticket.request_code) return ticket.request_code;
  if (ticket.request_id && /^(CR|TH|SR|TR|YC)-/i.test(ticket.request_id)) {
    return ticket.request_id.replace(/^TH-/, "CR-");
  }
  if (ticket.remark) {
    const match = ticket.remark.match(/(?:Tạo từ yêu cầu|Mã yêu cầu|Yêu cầu)[:\s]+([A-Z0-9-]+)/i)
      || ticket.remark.match(/\[(?:Mã yêu cầu:\s*)?([A-Z0-9-]+)\]/i);
    if (match && match[1] && !match[1].startsWith("TK-") && !match[1].startsWith("BTR-")) {
      return match[1].replace(/^TH-/, "CR-");
    }
  }
  if (ticket.document_link && /^(CR|TH|SR|TR|YC)-/i.test(ticket.document_link)) {
    return ticket.document_link.replace(/^TH-/, "CR-");
  }
  return "";
}

// Helper to extract or resolve request status from a ticket
export function getTicketRequestStatus(ticket: any, customMap?: Record<string, string>): string {
  if (!ticket) return "";
  const reqCode = getTicketRequestCode(ticket);
  if (!reqCode) return "";

  // Request status must synchronize with ticket status!
  let status = ticket.tt_status;
  if (!status) {
    status = ticket.request_status;
  }
  if (!status && customMap) {
    status = customMap[reqCode.toUpperCase()] || customMap[(ticket.request_id || "").toUpperCase()];
  }
  if (!status) return "";
  const sLower = status.toLowerCase();
  if (sLower === "resolved" || sLower === "closed") return "Completed";
  if (sLower === "in progress" || sLower === "in-progress" || sLower === "processing") return "In progress";
  if (sLower === "on hold" || sLower === "on-hold" || sLower === "hold") return "On Hold";
  if (sLower === "cancel" || sLower === "cancelled") return "Cancel";
  return status;
}

/**
 * Synchronizes ticket status, completion times, and linkages to the linked request (CR-, TH-, SR-, TR-),
 * guaranteeing ticket status and request status are completely unified in both database and local cache.
 */
export async function syncTicketToRequest(
  ticketIdOrDbId: string,
  extraUpdates?: {
    ttStatus?: string;
    endTime?: string;
    closeTime?: string;
    startTime?: string;
    title?: string;
    ttType?: string;
    category?: string;
  }
): Promise<boolean> {
  if (!ticketIdOrDbId) return false;
  try {
    const { data: tk, error: tkErr } = await supabase
      .from('tickets')
      .select('id, ticket_id, request_code, tt_status, start_time, end_time, close_time, tt_close_time, title, tt_type, category, remark, document_link')
      .or(`id.eq.${ticketIdOrDbId},ticket_id.eq.${ticketIdOrDbId}`)
      .maybeSingle();

    if (tkErr || !tk) return false;

    const rc = tk.request_code || getTicketRequestCode(tk);
    if (!rc) return false;

    let status = extraUpdates?.ttStatus || tk.tt_status || 'In progress';
    const sLower = status.toLowerCase();
    if (sLower === 'resolved' || sLower === 'closed') status = 'Completed';
    else if (sLower === 'in progress' || sLower === 'in-progress' || sLower === 'processing') status = 'In progress';
    else if (sLower === 'on hold' || sLower === 'on-hold' || sLower === 'hold') status = 'On Hold';
    else if (sLower === 'cancel' || sLower === 'cancelled') status = 'Cancel';

    const nowIso = new Date().toISOString();
    const reqUpdates: any = {
      tt_status: status,
      document_link: tk.ticket_id,
      updated_at: nowIso,
    };

    if (extraUpdates?.title || tk.title) reqUpdates.title = extraUpdates?.title || tk.title;
    if (extraUpdates?.ttType || tk.tt_type) reqUpdates.tt_type = extraUpdates?.ttType || tk.tt_type;
    if (extraUpdates?.category || tk.category) reqUpdates.category = extraUpdates?.category || tk.category;
    if (extraUpdates?.startTime || tk.start_time) {
      reqUpdates.start_time = extraUpdates?.startTime || tk.start_time;
      reqUpdates.event_time = extraUpdates?.startTime || (tk as any).event_time || tk.start_time;
    }

    const endTime = extraUpdates?.endTime || tk.end_time || tk.tt_close_time || tk.close_time;
    if (status === 'Completed') {
      const finalEnd = endTime || nowIso;
      reqUpdates.end_time = finalEnd;
      reqUpdates.close_time = finalEnd;
      reqUpdates.tt_close_time = finalEnd;
    }

    const rcClean = rc.trim();
    const crClean = rcClean.replace(/^TH-/i, 'CR-');
    const thClean = rcClean.replace(/^CR-/i, 'TH-');

    const { error: updateErr } = await supabase
      .from('tickets')
      .update(reqUpdates)
      .or(`ticket_id.eq.${rcClean},ticket_id.eq.${crClean},ticket_id.eq.${thClean},ticket_id.ilike.${rcClean},ticket_id.ilike.${crClean},ticket_id.ilike.${thClean},id.eq.${rcClean}`);

    if (updateErr) {
      console.warn('Error in syncTicketToRequest updating DB:', updateErr.message);
    }

    // Also update any request that references this ticket_id in document_link
    if (tk.ticket_id) {
      await supabase
        .from('tickets')
        .update(reqUpdates)
        .eq('document_link', tk.ticket_id);
    }

    // Also synchronize local storage cache for requests if running in browser
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('jpt_requests');
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            const rcUpper = rc.toUpperCase();
            let changed = false;
            list.forEach((item: any) => {
              const code = (item.code || item.id || '').toUpperCase();
              if (code === rcUpper || code === rcUpper.replace(/^CR-/, 'TH-') || code === rcUpper.replace(/^TH-/, 'CR-')) {
                item.status = status;
                if (status === 'Completed' && reqUpdates.end_time) {
                  item.completeTime = reqUpdates.end_time;
                  item.actualCompleteTime = reqUpdates.end_time;
                }
                changed = true;
              }
            });
            if (changed) {
              localStorage.setItem('jpt_requests', JSON.stringify(list));
            }
          }
        }
      } catch {}
    }

    return true;
  } catch (err) {
    console.warn('syncTicketToRequest caught error:', err);
    return false;
  }
}

/**
 * Automatically synchronizes request statuses in database and localStorage with ticket statuses
 * for all linked requests where ticket status and request status differ.
 */
export async function syncAllTicketRequestStatuses(): Promise<{ syncedCount: number }> {
  return withCache<{ syncedCount: number }>(
    'tickets:sync_statuses',
    async () => {
      try {
        const { data: allRows, error } = await supabase
          .from('tickets')
          .select('id, ticket_id, request_code, tt_status, start_time, end_time, close_time, tt_close_time, title, document_link, remark');

        if (error || !allRows) return { syncedCount: 0 };

        const requests = allRows.filter(r => {
          const tid = (r.ticket_id || '').toUpperCase();
          return tid.startsWith('CR-') || tid.startsWith('TH-') || tid.startsWith('SR-') || tid.startsWith('TR-');
        });

        const tickets = allRows.filter(t => {
          const tid = (t.ticket_id || '').toUpperCase();
          return !tid.startsWith('CR-') && !tid.startsWith('TH-') && !tid.startsWith('SR-') && !tid.startsWith('TR-') && !tid.startsWith('BTR-');
        });

        let syncedCount = 0;
        const nowIso = new Date().toISOString();

        for (const tk of tickets) {
          const rc = tk.request_code || getTicketRequestCode(tk);
          if (!rc || !tk.tt_status) continue;

          let targetStatus = tk.tt_status;
          const sLower = targetStatus.toLowerCase();
          if (sLower === 'resolved' || sLower === 'closed') targetStatus = 'Completed';
          else if (sLower === 'in progress' || sLower === 'in-progress' || sLower === 'processing') targetStatus = 'In progress';
          else if (sLower === 'on hold' || sLower === 'on-hold' || sLower === 'hold') targetStatus = 'On Hold';
          else if (sLower === 'cancel' || sLower === 'cancelled') targetStatus = 'Cancel';

          const rcUpper = rc.toUpperCase();
          const thUpper = rcUpper.replace(/^CR-/, 'TH-');
          const crUpper = rcUpper.replace(/^TH-/, 'CR-');

          const matchedReq = requests.find(r => {
            const rTid = (r.ticket_id || '').toUpperCase();
            return rTid === rcUpper || rTid === thUpper || rTid === crUpper || r.id === rc;
          });

          if (matchedReq) {
            let reqCurrentStatus = matchedReq.tt_status || 'New';
            if (reqCurrentStatus.toLowerCase() === 'resolved') reqCurrentStatus = 'Completed';
            if (reqCurrentStatus.toLowerCase() === 'in progress') reqCurrentStatus = 'In progress';

            if (reqCurrentStatus !== targetStatus) {
              const reqUpdates: any = {
                tt_status: targetStatus,
                document_link: tk.ticket_id,
                updated_at: nowIso,
              };
              if (targetStatus === 'Completed') {
                const finalEnd = tk.end_time || tk.tt_close_time || tk.close_time || nowIso;
                reqUpdates.end_time = finalEnd;
                reqUpdates.close_time = finalEnd;
                reqUpdates.tt_close_time = finalEnd;
              }

              const { error: updErr } = await supabase
                .from('tickets')
                .update(reqUpdates)
                .eq('id', matchedReq.id);

              if (!updErr) {
                syncedCount++;
                matchedReq.tt_status = targetStatus;
              }
            }
          }
        }

        // Also sync localStorage 'jpt_requests'
        if (typeof window !== 'undefined') {
          try {
            const raw = localStorage.getItem('jpt_requests');
            if (raw) {
              const list = JSON.parse(raw);
              if (Array.isArray(list)) {
                let changed = false;
                tickets.forEach(tk => {
                  const rc = tk.request_code || getTicketRequestCode(tk);
                  if (!rc || !tk.tt_status) return;

                  let targetStatus = tk.tt_status;
                  const sLower = targetStatus.toLowerCase();
                  if (sLower === 'resolved' || sLower === 'closed') targetStatus = 'Completed';
                  else if (sLower === 'in progress') targetStatus = 'In progress';
                  else if (sLower === 'on hold') targetStatus = 'On Hold';

                  const rcUpper = rc.toUpperCase();
                  list.forEach((item: any) => {
                    const code = (item.code || item.id || '').toUpperCase();
                    if (code === rcUpper || code === rcUpper.replace(/^CR-/, 'TH-') || code === rcUpper.replace(/^TH-/, 'CR-')) {
                      if (item.status !== targetStatus) {
                        item.status = targetStatus;
                        changed = true;
                      }
                    }
                  });
                });
                if (changed) {
                  localStorage.setItem('jpt_requests', JSON.stringify(list));
                }
              }
            }
          } catch {}
        }

        return { syncedCount };
      } catch (err) {
        console.warn('syncAllTicketRequestStatuses error:', err);
        return { syncedCount: 0 };
      }
    },
    180 // Chỉ đồng bộ nền tối đa 3 phút 1 lần để tiết kiệm Supabase Egress
  );
}


// Fetch all tickets (excluding Requests) with 2-minute In-Memory Cache
export async function fetchTickets(forceRefresh: boolean = false): Promise<Ticket[]> {
  return withCache<Ticket[]>(
    'tickets:all',
    async () => {
      try {
        const { data, error } = await supabase
          .from('tickets')
          .select('*')
          .order('created_at', { ascending: false })

        if (error) {
          console.error('Error fetching tickets:', error)
          return []
        }

        // Build map of request code -> status from all records in tickets table
        const requestStatusMap = new Map<string, string>();
        (data || []).forEach(t => {
          const tid = (t.ticket_id || '').toUpperCase();
          let status = t.tt_status || (t as any).status || 'New';
          if (status.toLowerCase() === 'resolved') status = 'Completed';
          if (status.toLowerCase() === 'in progress') status = 'In progress';
          if (t.id) requestStatusMap.set(t.id, status);
          if (tid) {
            requestStatusMap.set(tid, status);
            if (tid.startsWith('TH-')) requestStatusMap.set(tid.replace(/^TH-/, 'CR-'), status);
            if (tid.startsWith('CR-')) requestStatusMap.set(tid.replace(/^CR-/, 'TH-'), status);
          }
        });

        // Also include internal requests from localStorage if available
        if (typeof window !== 'undefined') {
          try {
            const raw = localStorage.getItem('jpt_requests');
            if (raw) {
              const list = JSON.parse(raw);
              if (Array.isArray(list)) {
                list.forEach((r: any) => {
                  const code = (r.code || r.id || '').toUpperCase();
                  let status = r.status || 'New';
                  if (status.toLowerCase() === 'resolved') status = 'Completed';
                  if (status.toLowerCase() === 'in progress') status = 'In progress';
                  if (code) requestStatusMap.set(code, status);
                  if (r.id) requestStatusMap.set(r.id, status);
                });
              }
            }
          } catch {}
        }

        // Filter out customer/service requests (CR-, TH-, SR-, TR-) and maintenance plans (BTR-, or tt_type = 'Maintenance')
        const ticketsOnly = (data || []).filter(t => {
          const tid = (t.ticket_id || '').toUpperCase();
          if (tid.startsWith('CR-') || tid.startsWith('TH-') || tid.startsWith('SR-') || tid.startsWith('TR-') || tid.startsWith('BTR-')) return false;
          if (t.tt_type === 'Maintenance' || t.tt_type?.toLowerCase() === 'maintenance') return false;
          return true;
        }).map(t => {
          const reqCode = getTicketRequestCode(t);
          // Synchronize request status with ticket status: if ticket has tt_status, request status follows ticket status
          let reqStatus = t.tt_status || (t as any).request_status;
          if (!reqStatus && reqCode) {
            reqStatus = requestStatusMap.get(reqCode.toUpperCase())
              || requestStatusMap.get((t.request_id || '').toUpperCase())
              || '';
          }
          if (reqStatus) {
            const sLower = reqStatus.toLowerCase();
            if (sLower === 'resolved' || sLower === 'closed') reqStatus = 'Completed';
            else if (sLower === 'in progress' || sLower === 'in-progress' || sLower === 'processing') reqStatus = 'In progress';
            else if (sLower === 'on hold' || sLower === 'on-hold' || sLower === 'hold') reqStatus = 'On Hold';
            else if (sLower === 'cancel' || sLower === 'cancelled') reqStatus = 'Cancel';
          }
          return {
            ...t,
            request_code: t.request_code || reqCode || undefined,
            request_status: reqStatus || undefined,
          };
        });

        // Run background sync for any out-of-sync requests in database
        if (typeof window !== 'undefined') {
          setTimeout(() => {
            syncAllTicketRequestStatuses().catch(e => console.warn('Background sync error:', e));
          }, 100);
        }

        return ticketsOnly;
      } catch (error) {
        console.error('Error fetching tickets:', error)
        return []
      }
    },
    120, // Cache 2 phút (120s)
    forceRefresh
  );
}

// Fetch single ticket by ID
export async function fetchTicketById(ticketId: string): Promise<Ticket | null> {
  try {
    const { data, error } = await supabase
      .from('tickets')
      .select('*')
      .eq('ticket_id', ticketId)
      .single()

    if (error) {
      console.error('Error fetching ticket:', error)
      return null
    }

    if (data) {
      const reqCode = getTicketRequestCode(data);
      let reqStatus = (data as any).request_status;
      if (!reqStatus && reqCode) {
        try {
          const { data: reqData } = await supabase
            .from('tickets')
            .select('tt_status')
            .or(`ticket_id.eq.${reqCode},ticket_id.eq.${reqCode.replace(/^CR-/, 'TH-')},ticket_id.eq.${reqCode.replace(/^TH-/, 'CR-')}`)
            .maybeSingle();
          if (reqData && reqData.tt_status) {
            reqStatus = reqData.tt_status;
          }
        } catch {}
      }
      return {
        ...data,
        request_code: data.request_code || reqCode || undefined,
        request_status: reqStatus || undefined,
      };
    }

    return data
  } catch (error) {
    console.error('Error fetching ticket:', error)
    return null
  }
}

// Update ticket
export async function updateTicket(ticketId: string, updates: any): Promise<{ success: boolean; error?: string }> {
  try {
    // First get the ticket to find its database ID - handle both formats
    let ticketDbId = ticketId;
    
    // If it looks like a ticket_id (TH-1021), fetch the database ID
    if (ticketId.includes('-')) {
      const { data: ticketData, error: fetchError } = await supabase
        .from('tickets')
        .select('id, request_code')
        .eq('ticket_id', ticketId)
        .maybeSingle()

      if (fetchError || !ticketData) {
        return { success: false, error: 'Ticket not found' }
      }
      ticketDbId = ticketData.id
    }

    const { error } = await supabase
      .from('tickets')
      .update({
        start_time: updates.startTime,
        end_time: updates.endTime,
        tt_status: updates.ttStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', ticketDbId)

    if (error) {
      console.error('Error updating ticket:', error)
      return { success: false, error: error.message }
    }

    // Synchronize status and completion time to linked customer request if request_code exists
    try {
      await syncTicketToRequest(ticketDbId, {
        ttStatus: updates.ttStatus,
        endTime: updates.endTime,
        startTime: updates.startTime,
      });
    } catch (syncErr) {
      console.warn('Error syncing to linked customer request:', syncErr);
    }

    // Add ticket update to history
    if (updates.updates) {
      await addTicketUpdate(ticketDbId, updates)
    }

    invalidateCache('tickets')
    invalidateCache('requests')
    invalidateCache('dashboard')
    invalidateCache('sidebar')
    invalidateCache('portal_tickets')
    invalidateCache('maintenance')
    return { success: true }
  } catch (error) {
    console.error('Error updating ticket:', error)
    return { success: false, error: String(error) }
  }
}

// Add ticket update/note
export async function addTicketUpdate(ticketDbId: string, updateData: any): Promise<boolean> {
  try {
    let updatedByName = updateData.updatedBy || updateData.updated_by || updateData.updater_name || null;
    if (!updatedByName && typeof window !== 'undefined') {
      try {
        const authSession = localStorage.getItem('jpt_auth_session');
        if (authSession) {
          const parsed = JSON.parse(authSession);
          if (parsed?.name) {
            updatedByName = parsed.name;
          } else if (parsed?.email) {
            updatedByName = parsed.email;
          }
        }
      } catch {}
    }

    const payload: any = {
      ticket_id: ticketDbId,
      update_content: updateData.updates || updateData.update_content || "",
      new_status: updateData.ttStatus || updateData.new_status || null,
    };

    if (updatedByName) {
      payload.updated_by = updatedByName;
    }

    const { error } = await supabase
      .from('ticket_updates')
      .insert([payload]);

    if (error) {
      console.warn('Error inserting ticket_update with updated_by, retrying without updated_by:', error.message);
      const fallbackPayload: any = {
        ticket_id: ticketDbId,
        update_content: updateData.updates || updateData.update_content || "",
        new_status: updateData.ttStatus || updateData.new_status || null,
      };
      const { error: fallbackError } = await supabase
        .from('ticket_updates')
        .insert([fallbackPayload]);

      if (fallbackError) {
        console.error('Error adding ticket update (fallback):', fallbackError);
        return false;
      }
    }

    return true;
  } catch (error) {
    console.error('Error adding ticket update:', error);
    return false;
  }
}

// Delete ticket
export async function deleteTicket(idOrTicketId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Find the ticket first to get both id and ticket_id
    const { data: ticketData } = await supabase
      .from('tickets')
      .select('id, ticket_id')
      .or(`id.eq.${idOrTicketId},ticket_id.eq.${idOrTicketId}`)
      .maybeSingle()

    const targetId = ticketData?.id || idOrTicketId
    const targetTicketId = ticketData?.ticket_id || idOrTicketId

    // Remove any related ticket_updates
    try {
      await supabase
        .from('ticket_updates')
        .delete()
        .or(`ticket_id.eq.${targetId},ticket_id.eq.${targetTicketId}`)
    } catch {}

    // Delete the ticket record
    const { error } = await supabase
      .from('tickets')
      .delete()
      .or(`id.eq.${targetId},ticket_id.eq.${targetTicketId}`)

    if (error) {
      console.error('Error deleting ticket:', error)
      return { success: false, error: error.message }
    }

    // Clear stale references on any linked Customer/Service/Task requests pointing to this deleted ticket
    try {
      if (targetTicketId && targetTicketId.toUpperCase().startsWith('TK-')) {
        const { data: linkedRows } = await supabase
          .from('tickets')
          .select('id, ticket_id, document_link, request_code')
          .or(`document_link.eq.${targetTicketId},document_link.eq.${targetId},request_code.eq.${targetTicketId}`)

        if (Array.isArray(linkedRows) && linkedRows.length > 0) {
          const crIds = linkedRows
            .filter((r: any) => {
              const code = String(r.ticket_id || '').toUpperCase()
              return code.startsWith('CR-') || code.startsWith('TH-')
            })
            .map((r: any) => r.id)

          const srTrIds = linkedRows
            .filter((r: any) => {
              const code = String(r.ticket_id || '').toUpperCase()
              return code.startsWith('SR-') || code.startsWith('TR-')
            })
            .map((r: any) => r.id)

          if (crIds.length > 0) {
            await supabase
              .from('tickets')
              .update({ document_link: null, tt_status: 'New' })
              .in('id', crIds)
          }

          if (srTrIds.length > 0) {
            await supabase
              .from('tickets')
              .update({ request_code: null })
              .in('id', srTrIds)
          }
        }
      }
    } catch (unlinkErr) {
      console.warn('Warning cleaning up deleted ticket references:', unlinkErr)
    }

    invalidateCache('tickets')
    invalidateCache('requests')
    invalidateCache('dashboard')
    invalidateCache('sidebar')
    invalidateCache('portal_tickets')
    invalidateCache('maintenance')
    invalidateCache('mywork')
    return { success: true }
  } catch (error) {
    console.error('Error deleting ticket:', error)
    return { success: false, error: String(error) }
  }
}

// Fetch updates history for a ticket
export async function fetchTicketUpdates(ticketDbId: string): Promise<any[]> {
  try {
    const { data, error } = await supabase
      .from('ticket_updates')
      .select('*')
      .eq('ticket_id', ticketDbId)
      .order('created_at', { ascending: true })

    if (error) {
      console.error('Error fetching ticket updates:', error)
      return []
    }

    return data || []
  } catch (error) {
    console.error('Error fetching ticket updates:', error)
    return []
  }
}

