"use client";

import { AdminShell } from "@/components/admin/shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { customers } from "@/lib/mock/data";
import { count, naira } from "@/lib/format";
import Image from "next/image";
import { useMemo, useState } from "react";

export default function CustomersPage() {
  const [query, setQuery] = useState("");
  const rows = useMemo(
    () => customers.filter((customer) => `${customer.name} ${customer.area} ${customer.email}`.toLowerCase().includes(query.trim().toLowerCase())),
    [query],
  );
  return (
    <AdminShell title="Customers">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight">Customers</h1>
          <p className="text-sm text-ink-soft">{count(customers.length)} accounts with a booking history.</p>
        </div>
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customers" aria-label="Search customers" className="max-w-xs" />
      </div>
      <Card className="mt-4 p-2">
        {rows.length === 0 ? <p className="px-4 py-10 text-sm text-ink-soft">No customer matches that search.</p> : null}
        <Table>
          <THead>
            <TH>Customer</TH>
            <TH>Area</TH>
            <TH>Since</TH>
            <TH>Bookings</TH>
            <TH>Spend</TH>
          </THead>
          <tbody>
            {rows.map((customer) => (
              <TR key={customer.id}>
                <TD>
                  <span className="flex items-center gap-2">
                    <span className="relative h-8 w-8 overflow-hidden rounded-full">
                      <Image src={customer.photo} alt="" fill className="object-cover" />
                    </span>
                    <span>
                      <span className="block font-semibold">{customer.name}</span>
                      <span className="text-xs text-ink-faint">{customer.email}</span>
                    </span>
                  </span>
                </TD>
                <TD>{customer.area}</TD>
                <TD>{customer.since}</TD>
                <TD>{customer.bookings}</TD>
                <TD className="font-bold">{naira(customer.spend)}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </Card>
    </AdminShell>
  );
}
