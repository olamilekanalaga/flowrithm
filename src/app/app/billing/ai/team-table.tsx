"use client";

import Image from "next/image";
import { useState } from "react";
import { DataTable, type Column } from "@/components/ui";
import { formatWalletMicros } from "@/features/saas/ai-wallet/model";
import { roleLabel } from "@/lib/saas/forms";
import { walletDateTime, type TeamUsage } from "./wallet-data";

function EmployeeName({ row }: { row: TeamUsage }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const initials = row.employee_name.split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join("").toUpperCase();
  return <span className="flex items-center gap-2">
    {row.avatar_path && !photoFailed
      ? <Image src={row.avatar_path} width={24} height={24} alt="" className="rounded-full" onError={() => setPhotoFailed(true)} />
      : <span aria-hidden="true" className="badge">{initials}</span>}
    {row.employee_name}
  </span>;
}

const columns: Column<TeamUsage>[] = [
  { key: "name", label: "Employee", render: row => <EmployeeName row={row} />, sortValue: row => row.employee_name, minWidth: "10rem", wrap: "words" },
  { key: "charge", label: "Expenditure", render: row => formatWalletMicros(row.charge_gbp_micros, true), sortValue: row => row.charge_gbp_micros, wrap: "nowrap" },
  { key: "credits", label: "Credits consumed", render: row => formatWalletMicros(row.credit_micros), sortValue: row => row.credit_micros, wrap: "nowrap" },
  { key: "role", label: "Role", render: row => roleLabel(row.role), sortValue: row => roleLabel(row.role), wrap: "words" },
  { key: "department", label: "Department", minWidth: "9rem", wrap: "words" },
  { key: "site_name", label: "Site", minWidth: "9rem", wrap: "words" },
  { key: "requests", label: "Requests" },
  { key: "average", label: "Avg. per request", render: row => formatWalletMicros(row.average_gbp_micros, true), sortValue: row => row.average_gbp_micros, wrap: "nowrap" },
  { key: "share", label: "Share of company spending", render: row => row.expenditure_percent === null ? "—" : row.expenditure_percent + "%",
    sortValue: row => row.expenditure_percent ?? 0, wrap: "nowrap" },
  { key: "lastActivity", label: "Last AI activity", render: row => walletDateTime(row.last_activity), sortValue: row => row.last_activity, wrap: "nowrap" },
];

export function TeamTable({ rows }: { rows: TeamUsage[] }) {
  return <DataTable columns={columns} rows={rows} label="Team AI consumption" placeholder="Search team consumption"
    empty="No AI requests in this period"
    rowKey={row => [row.employee_id, row.project_id, row.role].join("/")} />;
}
