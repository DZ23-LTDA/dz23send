"use client";

import { keepPreviousData } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@usesend/ui/src/card";
import { Label } from "@usesend/ui/src/label";
import { Switch } from "@usesend/ui/src/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@usesend/ui/src/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@usesend/ui/src/table";
import Spinner from "@usesend/ui/src/spinner";
import { api } from "~/trpc/react";
import { timeframeOptions } from "./constants";

export default function AdminEmailAnalyticsClient() {
  const [timeframe, setTimeframe] = useState<(typeof timeframeOptions)[number]["value"]>("today");
  const [paidOnly, setPaidOnly] = useState(false);
  const query = api.admin.getEmailAnalytics.useQuery({ timeframe, paidOnly }, { placeholderData: keepPreviousData });
  const data = query.data;
  const totals = data?.totals ?? { sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, hardBounced: 0 };
  const metrics = [["Sent", totals.sent], ["Delivered", totals.delivered], ["Opened", totals.opened], ["Clicked", totals.clicked], ["Bounced", totals.bounced], ["Complained", totals.complained], ["Hard bounced", totals.hardBounced]] as const;
  return <div className="space-y-6">
    <h2 className="text-xl font-semibold">Email analytics</h2>
    <div className="flex flex-wrap gap-4">
      <div className="w-48"><Label htmlFor="timeframe">Timeframe</Label><Select value={timeframe} onValueChange={(value) => setTimeframe(value as (typeof timeframeOptions)[number]["value"])}><SelectTrigger id="timeframe"><SelectValue placeholder="Select timeframe" /></SelectTrigger><SelectContent>{timeframeOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>
      <div className="flex items-center space-x-3"><Switch checked={paidOnly} onCheckedChange={setPaidOnly} id="paid" /><Label htmlFor="paid">Paid users only</Label></div>
    </div>
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">{metrics.map(([label, value]) => <Card key={label}><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{value.toLocaleString()}</p></CardContent></Card>)}</div>
    <Card className="overflow-hidden"><CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Usage by team</CardTitle>{data ? <p className="text-sm text-muted-foreground">Since {data.timeframe === "today" ? "today" : data.periodStart}</p> : null}</div>{query.isLoading ? <Spinner className="h-4 w-4" /> : null}</CardHeader><CardContent className="p-0"><Table><TableHeader><TableRow>{["Team", "Team ID", "Plan", "Sent", "Delivered", "Opened", "Clicked", "Bounced", "Complained", "Hard bounced"].map((label, index) => <TableHead key={label} className={index < 3 ? undefined : "text-right"}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>{query.isLoading ? <TableRow><TableCell colSpan={10} className="py-12 text-center"><Spinner className="h-6 w-6" /></TableCell></TableRow> : !data?.rows.length ? <TableRow><TableCell colSpan={10} className="py-12 text-center">No email activity found for this period.</TableCell></TableRow> : data.rows.map((row) => <TableRow key={row.teamId}><TableCell>{row.name}</TableCell><TableCell>{row.teamId}</TableCell><TableCell>{row.plan}</TableCell>{[row.sent, row.delivered, row.opened, row.clicked, row.bounced, row.complained, row.hardBounced].map((value, index) => <TableCell key={`${row.teamId}-${index}`} className="text-right">{value}</TableCell>)}</TableRow>)}</TableBody></Table></CardContent></Card>
  </div>;
}
