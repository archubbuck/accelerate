export async function adminSummary(client, tenant) {
  const { rows } = await client.query(`
    SELECT
      (SELECT count(*) FROM simulator_membership WHERE tenant = $1) AS enrollments,
      (SELECT count(*) FROM simulator_attempt
       WHERE tenant = $1 AND mode = 'exam' AND status = 'submitted') AS submitted_exams,
      (SELECT count(*) FROM simulator_support_ticket
       WHERE tenant = $1 AND status = 'open') AS open_tickets,
      statement_timestamp() AS refreshed_at
  `, [tenant]);
  const row = rows[0];
  return {
    enrollments: Number(row.enrollments),
    submittedExams: Number(row.submitted_exams),
    openTickets: Number(row.open_tickets),
    refreshedAt: row.refreshed_at
  };
}
