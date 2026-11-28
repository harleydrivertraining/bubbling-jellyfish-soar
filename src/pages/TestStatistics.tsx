"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showError } from "@/utils/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { addMonths, subMonths, format, parseISO, startOfMonth, isBefore, endOfDay } from "date-fns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import MonthlyTestBreakdown, { MonthlyTestStat } from "@/components/MonthlyTestBreakdown";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CheckCircle, XCircle, AlertTriangle, Car, Hand, TrendingUp, Users, CalendarDays, ShieldAlert, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

interface DrivingTest {
  id: string;
  student_id: string;
  student_name: string;
  test_date: string;
  passed: boolean;
  driving_faults: number;
  serious_faults: number;
  examiner_action: boolean;
  notes?: string;
}

interface StudentStat {
  studentId: string;
  studentName: string;
  totalTests: number;
  passCount: number;
  avgDrivingFaults: number;
  avgSeriousFaults: number;
}

interface ComparisonStats {
  passRate: number;
  avgDrivingFaults: number;
  avgSeriousFaults: number;
  examinerActionRate: number;
}

type StudentFilter = "all" | "passed" | "not-passed";
type StudentSort = "tests-desc" | "tests-asc" | "name-asc";

const TestStatistics: React.FC = () => {
  const { user, isLoading: isSessionLoading } = useSession();
  const [allTests, setAllTests] = useState<DrivingTest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [timeframe, setTimeframe] = useState<string>("last12months");
  const [reportEndDate, setReportEndDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  
  const [studentFilter, setStudentFilter] = useState<StudentFilter>("all");
  const [studentSort, setStudentSort] = useState<StudentSort>("tests-desc");
  const [nextTestOutcome, setNextTestOutcome] = useState<"pass" | "fail">("pass");
  const [nextTestExaminerAction, setNextTestExaminerAction] = useState<"yes" | "no">("no");
  const [nextTestDrivingFaults, setNextTestDrivingFaults] = useState("5");
  const [nextTestSeriousFault, setNextTestSeriousFault] = useState<"yes" | "no">("no");

  const fetchTests = useCallback(async () => {
    if (!user) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const { data, error } = await supabase
      .from("driving_tests")
      .select("*, students(name)")
      .eq("user_id", user.id)
      .order("test_date", { ascending: false });

    if (error) {
      console.error("Error fetching tests for stats:", error);
      showError("Failed to load test statistics.");
      setAllTests([]);
    } else {
      const formatted = (data || []).map(test => ({
        id: test.id,
        student_id: test.student_id,
        student_name: (test.students as { name: string })?.name || "Unknown Student",
        test_date: test.test_date,
        passed: test.passed,
        driving_faults: test.driving_faults,
        serious_faults: test.serious_faults,
        examiner_action: test.examiner_action,
        notes: test.notes,
      }));
      setAllTests(formatted);
    }
    setIsLoading(false);
  }, [user]);

  useEffect(() => {
    if (!isSessionLoading) {
      fetchTests();
    }
  }, [isSessionLoading, fetchTests]);

  const reportEnd = useMemo(() => {
    const parsedDate = parseISO(reportEndDate);
    return Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  }, [reportEndDate]);

  const filteredTests = useMemo(() => {
    const reportEndTime = endOfDay(reportEnd).getTime();
    let cutoff: Date | null = null;

    if (timeframe === "last6months") cutoff = subMonths(reportEnd, 6);
    else if (timeframe === "last12months") cutoff = startOfMonth(subMonths(reportEnd, 11));

    return allTests.filter((test) => {
      const testTime = parseISO(test.test_date).getTime();
      const isBeforeReportEnd = testTime <= reportEndTime;
      const isAfterCutoff = !cutoff || testTime >= cutoff.getTime();
      return isBeforeReportEnd && isAfterCutoff;
    });
  }, [allTests, timeframe, reportEnd]);

  const monthlyBreakdown = useMemo<MonthlyTestStat[]>(() => {
    const firstMonth = startOfMonth(subMonths(reportEnd, 11));

    return Array.from({ length: 12 }, (_, index) => {
      const monthStart = addMonths(firstMonth, index);
      const nextMonth = addMonths(monthStart, 1);
      const monthTests = allTests.filter((test) => {
        const testTime = parseISO(test.test_date).getTime();
        return testTime >= monthStart.getTime() && testTime < nextMonth.getTime() && testTime <= endOfDay(reportEnd).getTime();
      });
      const tests = monthTests.length;
      const passes = monthTests.filter((test) => test.passed).length;
      const examinerActions = monthTests.filter((test) => test.examiner_action).length;

      return {
        month: format(monthStart, "yyyy-MM"),
        monthLabel: format(monthStart, "MMMM yyyy"),
        tests,
        passes,
        failures: tests - passes,
        passRate: tests > 0 ? (passes / tests) * 100 : null,
        avgDrivingFaults: tests > 0 ? monthTests.reduce((sum, test) => sum + test.driving_faults, 0) / tests : null,
        avgSeriousFaults: tests > 0 ? monthTests.reduce((sum, test) => sum + test.serious_faults, 0) / tests : null,
        examinerActionRate: tests > 0 ? (examinerActions / tests) * 100 : null,
      };
    });
  }, [allTests, reportEnd]);

  const calculateMetrics = (tests: DrivingTest[]): ComparisonStats | null => {
    if (tests.length === 0) return null;
    const total = tests.length;
    const passed = tests.filter(t => t.passed).length;
    const totalDrivingFaults = tests.reduce((sum, t) => sum + t.driving_faults, 0);
    const totalSeriousFaults = tests.reduce((sum, t) => sum + t.serious_faults, 0);
    const examinerActions = tests.filter(t => t.examiner_action).length;

    return {
      passRate: (passed / total) * 100,
      avgDrivingFaults: totalDrivingFaults / total,
      avgSeriousFaults: totalSeriousFaults / total,
      examinerActionRate: (examinerActions / total) * 100,
    };
  };

  const stats = useMemo(() => {
    if (filteredTests.length === 0) return null;

    const currentMetrics = calculateMetrics(filteredTests);
    if (!currentMetrics) return null;

    // Stats before the last test
    const beforeLastMetrics = calculateMetrics(filteredTests.slice(1));

    // Stats before the current month
    const startOfThisMonth = startOfMonth(new Date());
    const beforeMonthTests = filteredTests.filter(t => isBefore(parseISO(t.test_date), startOfThisMonth));
    const beforeMonthMetrics = calculateMetrics(beforeMonthTests);

    const studentMap = new Map<string, StudentStat>();
    filteredTests.forEach(t => {
      if (!studentMap.has(t.student_id)) {
        studentMap.set(t.student_id, {
          studentId: t.student_id,
          studentName: t.student_name,
          totalTests: 0,
          passCount: 0,
          avgDrivingFaults: 0,
          avgSeriousFaults: 0,
        });
      }
      const s = studentMap.get(t.student_id)!;
      s.totalTests++;
      if (t.passed) s.passCount++;
      s.avgDrivingFaults += t.driving_faults;
      s.avgSeriousFaults += t.serious_faults;
    });

    let studentStats = Array.from(studentMap.values()).map(s => ({
      ...s,
      avgDrivingFaults: s.avgDrivingFaults / s.totalTests,
      avgSeriousFaults: s.avgSeriousFaults / s.totalTests,
    }));

    if (studentFilter === "passed") {
      studentStats = studentStats.filter(s => s.passCount > 0);
    } else if (studentFilter === "not-passed") {
      studentStats = studentStats.filter(s => s.passCount === 0);
    }

    studentStats.sort((a, b) => {
      if (studentSort === "tests-desc") return b.totalTests - a.totalTests;
      if (studentSort === "tests-asc") return a.totalTests - b.totalTests;
      if (studentSort === "name-asc") return a.studentName.localeCompare(b.studentName);
      return 0;
    });

    return {
      total: filteredTests.length,
      ...currentMetrics,
      beforeLastMetrics,
      beforeMonthMetrics,
      studentStats,
    };
  }, [filteredTests, studentFilter, studentSort]);

  const projectedStats = useMemo(() => {
    const drivingFaults = Math.max(0, Number(nextTestDrivingFaults) || 0);
    const hypotheticalTest: DrivingTest = {
      id: "next-test-preview",
      student_id: "next-test-preview",
      student_name: "Next test",
      test_date: format(new Date(), "yyyy-MM-dd"),
      passed: nextTestOutcome === "pass",
      driving_faults: drivingFaults,
      serious_faults: nextTestSeriousFault === "yes" ? 1 : 0,
      examiner_action: nextTestExaminerAction === "yes",
    };

    return calculateMetrics([...filteredTests, hypotheticalTest]);
  }, [filteredTests, nextTestDrivingFaults, nextTestOutcome, nextTestExaminerAction, nextTestSeriousFault]);

  const selectedStudentTests = useMemo(() => {
    if (!selectedStudentId) return [];
    return allTests.filter(t => t.student_id === selectedStudentId).sort((a, b) => parseISO(b.test_date).getTime() - parseISO(a.test_date).getTime());
  }, [allTests, selectedStudentId]);

  const selectedStudentName = useMemo(() => {
    return selectedStudentTests[0]?.student_name || "Student History";
  }, [selectedStudentTests]);

  const TrendIndicator = ({ current, previous, higherIsBetter = true }: { current: number, previous: number | undefined, higherIsBetter?: boolean }) => {
    if (previous === undefined) return <Minus className="h-4 w-4 text-muted-foreground" />;
    
    const diff = current - previous;
    if (Math.abs(diff) < 0.01) return <Minus className="h-4 w-4 text-muted-foreground" />;

    const isPositiveChange = higherIsBetter ? diff > 0 : diff < 0;
    const Icon = diff > 0 ? ArrowUpRight : ArrowDownRight;

    return (
      <div className={cn("flex items-center text-sm font-bold", isPositiveChange ? "text-green-600" : "text-destructive")}>
        <Icon className="h-4 w-4 mr-0.5" />
        {Math.abs(diff).toFixed(1)}{higherIsBetter ? "%" : ""}
      </div>
    );
  };

  if (isSessionLoading || isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map(i => <Card key={i}><CardContent className="p-6"><Skeleton className="h-12 w-full" /></CardContent></Card>)}
        </div>
        <Card><CardContent className="p-6"><Skeleton className="h-64 w-full" /></CardContent></Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Test Statistics</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review detailed results and compare performance month by month.</p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2">
            <Label htmlFor="timeframe">View:</Label>
            <Select value={timeframe} onValueChange={setTimeframe}>
              <SelectTrigger id="timeframe" className="w-[160px]">
                <SelectValue placeholder="Select timeframe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="last6months">Last 6 Months</SelectItem>
                <SelectItem value="last12months">Last 12 Months</SelectItem>
                <SelectItem value="alltime">All Time</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="report-end-date" className="whitespace-nowrap">12 months ending:</Label>
            <Input
              id="report-end-date"
              type="date"
              value={reportEndDate}
              max={format(new Date(), "yyyy-MM-dd")}
              onChange={(event) => setReportEndDate(event.target.value || format(new Date(), "yyyy-MM-dd"))}
              className="w-[165px]"
            />
          </div>
        </div>
      </div>

      {!stats ? (
        <Card>
          <CardContent className="p-12 text-center">
            <p className="text-muted-foreground">No test records found for the selected timeframe.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Total Tests</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold flex items-center">
                  <TrendingUp className="mr-2 h-5 w-5 text-blue-500" />
                  {stats.total}
                </div>
              </CardContent>
            </Card>
            
            <Card className={cn(stats.passRate <= 55 ? "bg-orange-50 border-orange-200 text-orange-900" : "bg-green-50 border-green-200 text-green-900")}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium opacity-70">Pass Rate</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold flex items-center">
                  {stats.passRate > 55 ? <CheckCircle className="mr-2 h-5 w-5" /> : <XCircle className="mr-2 h-5 w-5" />}
                  {stats.passRate.toFixed(1)}%
                </div>
              </CardContent>
            </Card>

            <Card className={cn(stats.avgDrivingFaults >= 6 ? "bg-orange-50 border-orange-200 text-orange-900" : "bg-green-50 border-green-200 text-green-900")}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium opacity-70">Avg. Driving Faults</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold flex items-center">
                  <Car className="mr-2 h-5 w-5" />
                  {stats.avgDrivingFaults.toFixed(1)}
                </div>
              </CardContent>
            </Card>

            <Card className={cn(stats.avgSeriousFaults >= 0.55 ? "bg-orange-50 border-orange-200 text-orange-900" : "bg-green-50 border-green-200 text-green-900")}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium opacity-70">Avg. Serious Faults</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold flex items-center">
                  <ShieldAlert className="mr-2 h-5 w-5" />
                  {stats.avgSeriousFaults.toFixed(1)}
                </div>
              </CardContent>
            </Card>

            <Card className={cn(stats.examinerActionRate >= 10 ? "bg-orange-50 border-orange-200 text-orange-900" : "bg-green-50 border-green-200 text-green-900")}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium opacity-70">Ex. Action Rate</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold flex items-center">
                  <Hand className="mr-2 h-5 w-5" />
                  {stats.examinerActionRate.toFixed(1)}%
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary/[0.08] via-background to-background shadow-sm">
            <CardHeader className="border-b border-primary/10 bg-background/35 pb-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <span className="rounded-lg bg-primary/10 p-2">
                      <TrendingUp className="h-5 w-5 text-primary" />
                    </span>
                    Next Test Impact Preview
                  </CardTitle>
                  <CardDescription className="mt-2 max-w-2xl">
                    Model one more test to see how the selected outcome would shift your statistics for this timeframe.
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="w-fit gap-1.5 bg-primary/10 text-primary hover:bg-primary/15">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  Scenario planning
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-5">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="relative overflow-hidden rounded-xl border bg-background/80 p-4 shadow-sm transition-colors hover:border-emerald-500/40">
                  <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" />
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <Label htmlFor="next-test-outcome" className="text-sm font-semibold">Result</Label>
                      <p className="mt-1 text-xs text-muted-foreground">Pass or fail</p>
                    </div>
                    <span className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600">
                      <CheckCircle className="h-4 w-4" />
                    </span>
                  </div>
                  <Select value={nextTestOutcome} onValueChange={(value) => setNextTestOutcome(value as "pass" | "fail")}>
                    <SelectTrigger id="next-test-outcome" className="bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pass">Pass</SelectItem>
                      <SelectItem value="fail">Fail</SelectItem>
                    </SelectContent>
                  </Select>
                  {projectedStats && (
                    <div className="mt-4 border-t pt-3">
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground">Projected pass rate</p>
                          <p className="mt-1 text-2xl font-bold tracking-tight">{projectedStats.passRate.toFixed(1)}%</p>
                        </div>
                        <Badge variant="outline" className={cn("shrink-0", projectedStats.passRate - stats.passRate >= 0 ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700" : "border-destructive/30 bg-destructive/10 text-destructive")}>
                          {projectedStats.passRate - stats.passRate >= 0 ? "+" : ""}{(projectedStats.passRate - stats.passRate).toFixed(1)} pts
                        </Badge>
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">Current: {stats.passRate.toFixed(1)}%</p>
                    </div>
                  )}
                </div>

                <div className="relative overflow-hidden rounded-xl border bg-background/80 p-4 shadow-sm transition-colors hover:border-sky-500/40">
                  <div className="absolute inset-x-0 top-0 h-1 bg-sky-500" />
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <Label htmlFor="next-test-examiner-action" className="text-sm font-semibold">Examiner interaction</Label>
                      <p className="mt-1 text-xs text-muted-foreground">Action during the test</p>
                    </div>
                    <span className="rounded-lg bg-sky-500/10 p-2 text-sky-600">
                      <Hand className="h-4 w-4" />
                    </span>
                  </div>
                  <Select value={nextTestExaminerAction} onValueChange={(value) => setNextTestExaminerAction(value as "yes" | "no")}>
                    <SelectTrigger id="next-test-examiner-action" className="bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="no">No interaction</SelectItem>
                      <SelectItem value="yes">Interaction occurred</SelectItem>
                    </SelectContent>
                  </Select>
                  {projectedStats && (
                    <div className="mt-4 border-t pt-3">
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground">Projected action rate</p>
                          <p className="mt-1 text-2xl font-bold tracking-tight">{projectedStats.examinerActionRate.toFixed(1)}%</p>
                        </div>
                        <Badge variant="outline" className={cn("shrink-0", projectedStats.examinerActionRate - stats.examinerActionRate <= 0 ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700" : "border-amber-500/30 bg-amber-500/10 text-amber-700")}>
                          {projectedStats.examinerActionRate - stats.examinerActionRate >= 0 ? "+" : ""}{(projectedStats.examinerActionRate - stats.examinerActionRate).toFixed(1)} pts
                        </Badge>
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">Current: {stats.examinerActionRate.toFixed(1)}%</p>
                    </div>
                  )}
                </div>

                <div className="relative overflow-hidden rounded-xl border bg-background/80 p-4 shadow-sm transition-colors hover:border-amber-500/40">
                  <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" />
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <Label htmlFor="next-test-driving-faults" className="text-sm font-semibold">Driving faults</Label>
                      <p className="mt-1 text-xs text-muted-foreground">Compare to the 6-fault benchmark</p>
                    </div>
                    <span className="rounded-lg bg-amber-500/10 p-2 text-amber-600">
                      <Car className="h-4 w-4" />
                    </span>
                  </div>
                  <Input
                    id="next-test-driving-faults"
                    type="number"
                    min="0"
                    step="1"
                    value={nextTestDrivingFaults}
                    onChange={(event) => setNextTestDrivingFaults(event.target.value)}
                    className="bg-background"
                  />
                  {projectedStats && (
                    <div className="mt-4 border-t pt-3">
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground">Projected fault average</p>
                          <p className="mt-1 text-2xl font-bold tracking-tight">{projectedStats.avgDrivingFaults.toFixed(1)}</p>
                        </div>
                        <Badge variant="outline" className={cn("shrink-0", projectedStats.avgDrivingFaults - stats.avgDrivingFaults <= 0 ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700" : "border-destructive/30 bg-destructive/10 text-destructive")}>
                          {projectedStats.avgDrivingFaults - stats.avgDrivingFaults >= 0 ? "+" : ""}{(projectedStats.avgDrivingFaults - stats.avgDrivingFaults).toFixed(1)}
                        </Badge>
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">Current: {stats.avgDrivingFaults.toFixed(1)} faults</p>
                    </div>
                  )}
                </div>

                <div className="relative overflow-hidden rounded-xl border bg-background/80 p-4 shadow-sm transition-colors hover:border-violet-500/40">
                  <div className="absolute inset-x-0 top-0 h-1 bg-violet-500" />
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <Label htmlFor="next-test-serious-fault" className="text-sm font-semibold">Serious fault</Label>
                      <p className="mt-1 text-xs text-muted-foreground">Critical fault on the test</p>
                    </div>
                    <span className="rounded-lg bg-violet-500/10 p-2 text-violet-600">
                      <ShieldAlert className="h-4 w-4" />
                    </span>
                  </div>
                  <Select value={nextTestSeriousFault} onValueChange={(value) => setNextTestSeriousFault(value as "yes" | "no")}>
                    <SelectTrigger id="next-test-serious-fault" className="bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="no">No serious fault</SelectItem>
                      <SelectItem value="yes">Serious fault occurred</SelectItem>
                    </SelectContent>
                  </Select>
                  {projectedStats && (
                    <div className="mt-4 border-t pt-3">
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground">Projected serious faults</p>
                          <p className="mt-1 text-2xl font-bold tracking-tight">{projectedStats.avgSeriousFaults.toFixed(1)}</p>
                        </div>
                        <Badge variant="outline" className={cn("shrink-0", projectedStats.avgSeriousFaults - stats.avgSeriousFaults <= 0 ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700" : "border-destructive/30 bg-destructive/10 text-destructive")}>
                          {projectedStats.avgSeriousFaults - stats.avgSeriousFaults >= 0 ? "+" : ""}{(projectedStats.avgSeriousFaults - stats.avgSeriousFaults).toFixed(1)}
                        </Badge>
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">Current: {stats.avgSeriousFaults.toFixed(1)} faults</p>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-6">
              <Card className="flex h-full flex-col">
                <CardHeader>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <CardTitle className="flex items-center">
                        <Users className="mr-2 h-5 w-5" />
                        Performance by Student
                      </CardTitle>
                      <CardDescription>Click a student name to view their full test history.</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select value={studentFilter} onValueChange={(v) => setStudentFilter(v as StudentFilter)}>
                        <SelectTrigger className="w-[130px] h-8 text-xs">
                          <SelectValue placeholder="Filter" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Students</SelectItem>
                          <SelectItem value="passed">Has Passed</SelectItem>
                          <SelectItem value="not-passed">Not Passed Yet</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={studentSort} onValueChange={(v) => setStudentSort(v as StudentSort)}>
                        <SelectTrigger className="w-[130px] h-8 text-xs">
                          <SelectValue placeholder="Sort" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="tests-desc">Most Tests</SelectItem>
                          <SelectItem value="tests-asc">Least Tests</SelectItem>
                          <SelectItem value="name-asc">Name (A-Z)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex min-h-0 flex-1 flex-col">
                  <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
                    <Table>
                      <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead className="text-center">Tests</TableHead>
                        <TableHead className="text-center">Passes</TableHead>
                        <TableHead className="text-right">Avg. Faults</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {stats.studentStats.map((s) => (
                        <TableRow key={s.studentId}>
                          <TableCell className="font-medium">
                            <button 
                              onClick={() => setSelectedStudentId(s.studentId)}
                              className="text-blue-600 hover:underline text-left"
                            >
                              {s.studentName}
                            </button>
                          </TableCell>
                          <TableCell className="text-center">{s.totalTests}</TableCell>
                          <TableCell className="text-center">
                            <span className={cn(s.passCount > 0 ? "text-green-600 font-semibold" : "text-muted-foreground")}>
                              {s.passCount}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            {s.avgDrivingFaults.toFixed(1)} / {s.avgSeriousFaults.toFixed(1)}
                          </TableCell>
                        </TableRow>
                      ))}
                      {stats.studentStats.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                            No students match the selected filter.
                          </TableCell>
                        </TableRow>
                      )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Hand className="mr-2 h-5 w-5" />
                    Safety Metrics
                  </CardTitle>
                  <CardDescription>Analysis of examiner interventions and serious faults.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span>Examiner Action Rate</span>
                      <span className="font-semibold">{stats.examinerActionRate.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                      <div 
                        className={cn(
                          "h-full transition-all",
                          stats.examinerActionRate >= 10 ? "bg-orange-500" : "bg-green-500"
                        )} 
                        style={{ width: `${Math.min(100, stats.examinerActionRate)}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">Percentage of tests where the examiner had to take physical action.</p>
                  </div>

                  <div className="pt-4 border-t">
                    <h4 className="text-sm font-semibold mb-2">Quick Insights</h4>
                    <ul className="text-sm space-y-2 text-muted-foreground">
                      <li>• Most students pass within {stats.total > 0 ? (stats.total / stats.studentStats.length).toFixed(1) : 0} attempts on average.</li>
                      <li>• Serious faults are {stats.avgSeriousFaults < 0.55 ? "relatively low" : "a common area for improvement"}.</li>
                      <li>• Your current pass rate is {stats.passRate > 55 ? "above" : "below"} your target benchmark.</li>
                    </ul>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <TrendingUp className="mr-2 h-5 w-5" />
                    Statistical Trends
                  </CardTitle>
                  <CardDescription>How your metrics have changed over time.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-4 text-center mb-6">
                    <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Metric</div>
                    <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Since Last Test</div>
                    <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Since Last Month</div>
                  </div>
                  
                  <div className="space-y-6">
                    {[
                      { label: "Pass Rate", key: "passRate", higherIsBetter: true },
                      { label: "Driving Faults", key: "avgDrivingFaults", higherIsBetter: false },
                      { label: "Serious Faults", key: "avgSeriousFaults", higherIsBetter: false },
                      { label: "Ex. Action", key: "examinerActionRate", higherIsBetter: false },
                    ].map((metric) => (
                      <div key={metric.label} className="grid grid-cols-3 gap-4 items-center py-3 border-b last:border-0">
                        <div className="text-sm font-bold text-left">{metric.label}</div>
                        <div className="flex justify-center">
                          <TrendIndicator 
                            current={stats[metric.key as keyof ComparisonStats] as number} 
                            previous={stats.beforeLastMetrics?.[metric.key as keyof ComparisonStats]} 
                            higherIsBetter={metric.higherIsBetter}
                          />
                        </div>
                        <div className="flex justify-center">
                          <TrendIndicator 
                            current={stats[metric.key as keyof ComparisonStats] as number} 
                            previous={stats.beforeMonthMetrics?.[metric.key as keyof ComparisonStats]} 
                            higherIsBetter={metric.higherIsBetter}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}

      <MonthlyTestBreakdown
        rows={monthlyBreakdown}
        startDate={startOfMonth(subMonths(reportEnd, 11))}
        endDate={reportEnd}
      />

      <Dialog open={!!selectedStudentId} onOpenChange={(open) => !open && setSelectedStudentId(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              {selectedStudentName} - Test History
            </DialogTitle>
            <DialogDescription>
              Chronological list of all driving test attempts.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 mt-4">
            {selectedStudentTests.map((test) => (
              <Card key={test.id} className="overflow-hidden">
                <div className={cn(
                  "h-1 w-full",
                  test.passed ? "bg-green-500" : "bg-destructive"
                )} />
                <CardContent className="p-4">
                  <div className="flex flex-col sm:flex-row justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <CalendarDays className="h-4 w-4 text-muted-foreground" />
                        {format(parseISO(test.test_date), "PPP")}
                      </div>
                      <div className="flex items-center gap-2">
                        {test.passed ? (
                          <Badge className="bg-green-500 hover:bg-green-600">Passed</Badge>
                        ) : (
                          <Badge variant="destructive">Failed</Badge>
                        )}
                        {test.examiner_action && (
                          <Badge variant="outline" className="text-orange-600 border-orange-600">
                            Examiner Action
                          </Badge>
                        )}
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div className="flex items-center gap-2">
                        <Car className="h-4 w-4 text-muted-foreground" />
                        <span>Driving Faults: <strong>{test.driving_faults}</strong></span>
                      </div>
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                        <span>Serious Faults: <strong>{test.serious_faults}</strong></span>
                      </div>
                    </div>
                  </div>
                  {test.notes && (
                    <div className="mt-3 pt-3 border-t text-sm text-muted-foreground italic">
                      "{test.notes}"
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default TestStatistics;