import React from "react";
import { CalendarDays, CheckCircle, Hand, XCircle } from "lucide-react";
import { format } from "date-fns";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface MonthlyTestStat {
  month: string;
  monthLabel: string;
  tests: number;
  passes: number;
  failures: number;
  passRate: number | null;
  avgDrivingFaults: number | null;
  avgSeriousFaults: number | null;
  examinerActionRate: number | null;
}

interface MonthlyTestBreakdownProps {
  rows: MonthlyTestStat[];
  startDate: Date;
  endDate: Date;
}

const MonthlyTestBreakdown: React.FC<MonthlyTestBreakdownProps> = ({ rows, startDate, endDate }) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5" />
          Monthly Breakdown
        </CardTitle>
        <CardDescription>
          Detailed results for each month from {format(startDate, "MMM yyyy")} to {format(endDate, "MMM yyyy")}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-center">Tests</TableHead>
                <TableHead className="text-center">Passed</TableHead>
                <TableHead className="text-center">Failed</TableHead>
                <TableHead className="text-right">Pass Rate</TableHead>
                <TableHead className="text-right">Avg. Driving Faults</TableHead>
                <TableHead className="text-right">Avg. Serious Faults</TableHead>
                <TableHead className="text-right">Examiner Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.month}>
                  <TableCell className="font-medium whitespace-nowrap">{row.monthLabel}</TableCell>
                  <TableCell className="text-center">{row.tests}</TableCell>
                  <TableCell className="text-center">
                    <span className="inline-flex items-center gap-1 text-green-600">
                      <CheckCircle className="h-3.5 w-3.5" />
                      {row.passes}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    <span className={cn("inline-flex items-center gap-1", row.failures > 0 ? "text-destructive" : "text-muted-foreground")}>
                      <XCircle className="h-3.5 w-3.5" />
                      {row.failures}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-semibold">
                    {row.passRate === null ? "—" : `${row.passRate.toFixed(1)}%`}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.avgDrivingFaults === null ? "—" : row.avgDrivingFaults.toFixed(1)}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.avgSeriousFaults === null ? "—" : row.avgSeriousFaults.toFixed(1)}
                  </TableCell>
                  <TableCell className="text-right">
                    <span className="inline-flex items-center justify-end gap-1">
                      <Hand className="h-3.5 w-3.5 text-muted-foreground" />
                      {row.examinerActionRate === null ? "—" : `${row.examinerActionRate.toFixed(1)}%`}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
};

export default MonthlyTestBreakdown;
