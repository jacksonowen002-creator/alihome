"use client";

import { bookingsByMonth } from "@/lib/mock/data";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function BookingsChart() {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={bookingsByMonth} barSize={18}>
          <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "#6B7C8A", fontSize: 12 }} />
          <YAxis hide />
          <Tooltip
            cursor={{ fill: "rgba(14,159,142,0.08)" }}
            contentStyle={{ borderRadius: 12, borderColor: "#E3EBEE", fontSize: 12 }}
          />
          <Bar dataKey="bookings" radius={[6, 6, 0, 0]} fill="#0E9F8E" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
