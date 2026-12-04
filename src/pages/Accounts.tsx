"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showError, showSuccess } from "@/utils/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  format, 
  isBefore, 
  addDays, 
  addWeeks, 
  addMonths, 
  parseISO, 
  startOfDay, 
  startOfYear, 
  endOfYear, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek,
  setMonth,
  setYear
} from "date-fns";
import { 
  PoundSterling, 
  TrendingUp, 
  Clock, 
  CalendarDays, 
  Wallet,
  Receipt,
  User,
  Calendar,
  PlusCircle,
  Coins,
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  Tag,
  ChevronDown,
  ChevronUp,
  PieChart as PieChartIcon,
  Settings2,
  Repeat,
  Filter,
  Trash2
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import AddAdditionalIncomeForm from "@/components/AddAdditionalIncomeForm";
import AddExpenditureForm from "@/components/AddExpenditureForm";
import ManageRecurringExpenditures from "@/components/ManageRecurringExpenditures";
import ManageAccountCategories from "@/components/ManageAccountCategories";
import DatePicker from "@/components/DatePicker";
import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip as RechartsTooltip } from 'recharts';
import {
  calculateLessonPrice,
  getHourlyRateForOption,
  normalizeStudentPricingOption,
  type StudentPricingOption,
} from "@/utils/lesson-pricing";

interface IncomeTransaction {
  id: string;
  type: 'lesson' | 'package' | 'additional';
  date: string;
  amount: number;
  description: string;
  student_name: string;
  category: string;
  // Metadata for deletion
  package_id?: string;
  hours_deducted?: number;
}

interface ExpenditureTransaction {
  id: string;
  date: string;
  amount: number;
  description: string;
  category: string;
}

const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#84cc16'];
const EXP_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#8b5cf6', '#3b82f6', '#06b6d4', '#ec4899', '#64748b'];

const getTaxYearRange = (startYear: number) => {
  const start = new Date(startYear, 3, 6);
  const end = new Date(startYear + 1, 3, 5, 23, 59, 59);
  return { start, end };
};

const getTaxYearStartForDate = (date: Date) => {
  const year = date.getFullYear();
  const taxYearStartThisYear = new Date(year, 3, 6);
  return isBefore(date, taxYearStartThisYear) ? year - 1 : year;
};

type TimeframeType = 'tax-year' | 'calendar-year' | 'month' | 'week';

const Accounts: React.FC = () => {
  const { user, isLoading: isSessionLoading } = useSession();
  const [isLoading, setIsLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [incomeTransactions, setIncomeTransactions] = useState<IncomeTransaction[]>([]);
  const [expenditureTransactions, setExpenditureTransactions] = useState<ExpenditureTransaction[]>([]);
  const [unpaidLessons, setUnpaidLessons] = useState<any[]>([]);
  
  const [isAddIncomeOpen, setIsAddIncomeOpen] = useState(false);
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [isAddRecurringOpen, setIsAddRecurringOpen] = useState(false);
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [isIncomeLogExpanded, setIsIncomeLogExpanded] = useState(false);
  const [isExpenditureLogExpanded, setIsExpenditureLogExpanded] = useState(false);
  
  const [timeframe, setTimeframe] = useState<TimeframeType>('tax-year');
  const [selectedTaxYearStart, setSelectedTaxYearStart] = useState<number>(getTaxYearStartForDate(new Date()));
  const [baseDate, setBaseDate] = useState<Date>(new Date());

  const processRecurringExpenditures = useCallback(async () => {
    if (!user) return;

    const { data: recurringItems, error } = await supabase
      .from("recurring_expenditures")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_active", true);

    if (error || !recurringItems) return;

    const today = startOfDay(new Date());
    let processedCount = 0;

    for (const item of recurringItems) {
      let lastDate = item.last_processed_date ? parseISO(item.last_processed_date) : parseISO(item.start_date);
      const endDate = item.end_date ? parseISO(item.end_date) : null;
      const maxOccurrences = item.max_occurrences;
      let currentOccurrences = item.current_occurrences || 0;
      
      let nextDate = item.last_processed_date ? null : lastDate;
      
      if (item.last_processed_date) {
        if (item.frequency === 'daily') nextDate = addDays(lastDate, 1);
        else if (item.frequency === 'weekly') nextDate = addWeeks(lastDate, 1);
        else if (item.frequency === 'fortnightly') nextDate = addWeeks(lastDate, 2);
        else if (item.frequency === 'monthly') nextDate = addMonths(lastDate, 1);
      }

      const newExpenditures = [];
      let currentProcessingDate = nextDate;

      while (
        currentProcessingDate && 
        (isBefore(currentProcessingDate, today) || currentProcessingDate.getTime() === today.getTime()) &&
        (!endDate || isBefore(currentProcessingDate, endDate) || currentProcessingDate.getTime() === endDate.getTime()) &&
        (!maxOccurrences || currentOccurrences < maxOccurrences)
      ) {
        newExpenditures.push({
          user_id: user.id,
          amount: item.amount,
          description: `${item.description} (Recurring)`,
          category: item.category,
          date: format(currentProcessingDate, "yyyy-MM-dd")
        });

        lastDate = currentProcessingDate;
        currentOccurrences++;

        if (item.frequency === 'daily') currentProcessingDate = addDays(currentProcessingDate, 1);
        else if (item.frequency === 'weekly') currentProcessingDate = addWeeks(currentProcessingDate, 1);
        else if (item.frequency === 'fortnightly') currentProcessingDate = addWeeks(currentProcessingDate, 2);
        else if (item.frequency === 'monthly') currentProcessingDate = addMonths(currentProcessingDate, 1);
      }

      if (newExpenditures.length > 0) {
        const { error: insertError } = await supabase.from("expenditures").insert(newExpenditures);
        if (!insertError) {
          await supabase
            .from("recurring_expenditures")
            .update({ 
              last_processed_date: format(lastDate, "yyyy-MM-dd"),
              current_occurrences: currentOccurrences
            })
            .eq("id", item.id);
          processedCount += newExpenditures.length;
        }
      }
      
      const reachedEndDate = endDate && (isBefore(endDate, today) || endDate.getTime() === today.getTime()) && lastDate.getTime() === endDate.getTime();
      const reachedMaxOccurrences = maxOccurrences && currentOccurrences >= maxOccurrences;

      if (reachedEndDate || reachedMaxOccurrences) {
        await supabase
          .from("recurring_expenditures")
          .update({ is_active: false })
          .eq("id", item.id);
      }
    }

    if (processedCount > 0) {
      showSuccess(`Processed ${processedCount} recurring expenditures.`);
    }
  }, [user]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);

    await processRecurringExpenditures();

    try {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("hourly_rate, rate_1h, rate_1_5h, rate_2h, custom_hourly_rate_1, custom_hourly_rate_2, custom_hourly_rate_3")
        .eq("id", user.id)
        .single();
      if (profileError) throw profileError;
      
      setProfile(profileData);

      const [creditTxRes, lessonsRes, additionalRes, expensesRes, studentsRes] = await Promise.all([
        supabase.from("pre_paid_hours_transactions")
          .select(`
            id, 
            hours_deducted, 
            transaction_date, 
            booking_id,
            bookings(id, title, start_time, status, student_id, students(name, pricing_option)),
            pre_paid_hours(id, amount_paid, package_hours)
          `)
          .eq("user_id", user.id),
        supabase.from("bookings").select("id, title, start_time, end_time, is_paid, status, student_id, students(name, pricing_option)").eq("user_id", user.id).eq("status", "completed").order("start_time", { ascending: false }),
        supabase.from("additional_income").select("*").eq("user_id", user.id),
        supabase.from("expenditures").select("*").eq("user_id", user.id),
        supabase.from("students").select("id, name, pricing_option").eq("user_id", user.id)
      ]);

      const queryError = creditTxRes.error || lessonsRes.error || additionalRes.error || expensesRes.error || studentsRes.error;
      if (queryError) throw queryError;

      const studentsById = new Map((studentsRes.data || []).map(student => [student.id, student]));
      const income: IncomeTransaction[] = [];
      const unpaid: any[] = [];
      const creditPaidBookingIds = new Set<string>();

      // 1. Process Pre-paid Credit Usage (Earned Revenue)
      creditTxRes.data?.forEach(tx => {
        const booking = tx.bookings as any;
        const pkg = tx.pre_paid_hours as any;
        
        if (tx.booking_id) {
          creditPaidBookingIds.add(tx.booking_id);
        }

        if (booking?.status === 'completed') {
          const joinedStudent = Array.isArray(booking.students) ? booking.students[0] : booking.students;
          const student = (booking.student_id ? studentsById.get(booking.student_id) : undefined) || joinedStudent;
          const pricingOption = normalizeStudentPricingOption(student?.pricing_option);
          const packageRate = (pkg?.amount_paid && pkg?.package_hours)
            ? (pkg.amount_paid / pkg.package_hours)
            : (profileData?.hourly_rate || 0);
          const effectiveRate = pricingOption === "default"
            ? packageRate
            : getHourlyRateForOption(profileData, pricingOption);
          const earnedAmount = tx.hours_deducted * effectiveRate;
          
          income.push({
            id: tx.id,
            type: 'package',
            date: booking.start_time,
            amount: earnedAmount,
            description: "Lesson (Pre-paid Credit)",
            student_name: student?.name || "Unknown",
            category: "Driving Lessons",
            package_id: pkg?.id,
            hours_deducted: tx.hours_deducted
          });
        }
      });

      // 2. Process Individual Lessons (Cash/Bank)
      lessonsRes.data?.forEach(lesson => {
        const isCredit = creditPaidBookingIds.has(lesson.id);
        const joinedStudent = Array.isArray((lesson as any).students)
          ? (lesson as any).students[0]
          : (lesson as any).students;
        const student = (lesson.student_id ? studentsById.get(lesson.student_id) : undefined) || joinedStudent;
        const duration = (new Date(lesson.end_time).getTime() - new Date(lesson.start_time).getTime()) / 3600000;
        const value = calculateLessonPrice(duration, profileData, student?.pricing_option as StudentPricingOption | undefined);

        if (isCredit) return;

        if (lesson.is_paid) {
          income.push({
            id: lesson.id,
            type: 'lesson',
            date: lesson.start_time,
            amount: value,
            description: "Individual Lesson Payment",
            student_name: student?.name || "Unknown",
            category: "Driving Lessons"
          });
        } else {
          unpaid.push({ ...lesson, students: student, value });
        }
      });

      // 3. Additional Income
      additionalRes.data?.forEach(item => {
        income.push({
          id: item.id,
          type: 'additional',
          date: item.date,
          amount: item.amount,
          description: item.description,
          student_name: "Other Income",
          category: item.category || "Other"
        });
      });

      setIncomeTransactions(income.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      setExpenditureTransactions((expensesRes.data || []).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      setUnpaidLessons(unpaid);

    } catch (error: any) {
      console.error("Error fetching accounts data:", error);
      showError("Failed to load financial data.");
    } finally {
      setIsLoading(false);
    }
  }, [user, processRecurringExpenditures]);

  useEffect(() => {
    if (!isSessionLoading) fetchData();
  }, [isSessionLoading, fetchData]);

  const handleDeleteIncome = async (item: IncomeTransaction) => {
    if (!user) return;

    try {
      if (item.type === 'additional') {
        const { error } = await supabase.from("additional_income").delete().eq("id", item.id);
        if (error) throw error;
      } else if (item.type === 'lesson') {
        // Mark as unpaid instead of deleting the booking
        const { error } = await supabase.from("bookings").update({ is_paid: false }).eq("id", item.id);
        if (error) throw error;
      } else if (item.type === 'package') {
        // 1. Return hours to package
        if (item.package_id && item.hours_deducted) {
          const { data: pkg } = await supabase.from("pre_paid_hours").select("remaining_hours").eq("id", item.package_id).single();
          if (pkg) {
            await supabase.from("pre_paid_hours").update({ remaining_hours: pkg.remaining_hours + item.hours_deducted }).eq("id", item.package_id);
          }
        }
        // 2. Delete transaction record
        const { error } = await supabase.from("pre_paid_hours_transactions").delete().eq("id", item.id);
        if (error) throw error;
      }
      
      showSuccess("Income item removed.");
      fetchData();
    } catch (err: any) {
      console.error("Delete error:", err);
      showError("Failed to delete item: " + err.message);
    }
  };

  const activeRange = useMemo(() => {
    switch(timeframe) {
      case 'calendar-year':
        return { start: startOfYear(baseDate), end: endOfYear(baseDate) };
      case 'month':
        return { start: startOfMonth(baseDate), end: endOfMonth(baseDate) };
      case 'week':
        return { start: startOfWeek(baseDate, { weekStartsOn: 1 }), end: endOfWeek(baseDate, { weekStartsOn: 1 }) };
      default:
        return getTaxYearRange(selectedTaxYearStart);
    }
  }, [timeframe, selectedTaxYearStart, baseDate]);

  const filteredIncome = useMemo(() => {
    return incomeTransactions.filter(tx => {
      const date = new Date(tx.date);
      return date >= activeRange.start && date <= activeRange.end;
    });
  }, [incomeTransactions, activeRange]);

  const filteredExpenditure = useMemo(() => {
    return expenditureTransactions.filter(tx => {
      const date = new Date(tx.date);
      return date >= activeRange.start && date <= activeRange.end;
    });
  }, [expenditureTransactions, activeRange]);

  const stats = useMemo(() => {
    const totalIncome = filteredIncome.reduce((sum, tx) => sum + tx.amount, 0);
    const totalExpenditure = filteredExpenditure.reduce((sum, tx) => sum + tx.amount, 0);
    const netProfit = totalIncome - totalExpenditure;
    
    const pendingIncome = unpaidLessons.reduce((sum, l) => sum + l.value, 0);

    const categoryMap: Record<string, number> = {};
    filteredIncome.forEach(tx => {
      categoryMap[tx.category] = (categoryMap[tx.category] || 0) + tx.amount;
    });

    const chartData = Object.entries(categoryMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    const expCategoryMap: Record<string, number> = {};
    filteredExpenditure.forEach(tx => {
      expCategoryMap[tx.category] = (expCategoryMap[tx.category] || 0) + tx.amount;
    });

    const expChartData = Object.entries(expCategoryMap)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return { totalIncome, totalExpenditure, netProfit, pendingIncome, chartData, expChartData };
  }, [filteredIncome, filteredExpenditure, unpaidLessons]);

  const availableYears = useMemo(() => {
    const currentYear = getTaxYearStartForDate(new Date());
    return [currentYear, currentYear - 1, currentYear - 2, currentYear - 3];
  }, []);

  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  if (isSessionLoading || isLoading) {
    return <div className="space-y-6"><Skeleton className="h-10 w-48" /><div className="grid gap-4 md:grid-cols-3"><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div></div>;
  }

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Accounts</h1>
          <p className="text-muted-foreground font-medium">
            {timeframe === 'tax-year' 
              ? `Tax Year: 6th April ${selectedTaxYearStart} — 5th April ${selectedTaxYearStart + 1}`
              : timeframe === 'calendar-year'
              ? `Calendar Year: ${baseDate.getFullYear()}`
              : timeframe === 'month'
              ? `Month: ${format(baseDate, "MMMM yyyy")}`
              : `Week: ${format(startOfWeek(baseDate, { weekStartsOn: 1 }), "MMM d")} — ${format(endOfWeek(baseDate, { weekStartsOn: 1 }), "MMM d, yyyy")}`
            }
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <Dialog open={isAddIncomeOpen} onOpenChange={setIsAddIncomeOpen}>
            <DialogTrigger asChild>
              <Button className="font-bold bg-green-600 hover:bg-green-700">
                <PlusCircle className="mr-2 h-4 w-4" /> Add Income
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add Additional Income</DialogTitle>
              </DialogHeader>
              <AddAdditionalIncomeForm onSuccess={fetchData} onClose={() => setIsAddIncomeOpen(false)} />
            </DialogContent>
          </Dialog>

          <Dialog open={isAddExpenseOpen} onOpenChange={setIsAddExpenseOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="font-bold border-red-200 text-red-700 hover:bg-red-50">
                <PlusCircle className="mr-2 h-4 w-4" /> Add Expenditure
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add Business Expenditure</DialogTitle>
              </DialogHeader>
              <AddExpenditureForm onSuccess={fetchData} onClose={() => setIsAddExpenseOpen(false)} />
            </DialogContent>
          </Dialog>

          <Dialog open={isManageCategoriesOpen} onOpenChange={setIsManageCategoriesOpen}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="icon" className="h-10 w-10">
                <Settings2 className="h-5 w-5" />
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>Manage Categories</DialogTitle>
                <CardDescription>Add or edit your custom income and expenditure categories.</CardDescription>
              </DialogHeader>
              <Tabs defaultValue="income_cat" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="income_cat">Income</TabsTrigger>
                  <TabsTrigger value="expense_cat">Expenditure</TabsTrigger>
                </TabsList>
                <TabsContent value="income_cat" className="mt-4">
                  <ManageAccountCategories type="income" onUpdate={fetchData} />
                </TabsContent>
                <TabsContent value="expense_cat" className="mt-4">
                  <ManageAccountCategories type="expenditure" onUpdate={fetchData} />
                </TabsContent>
              </Tabs>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center bg-muted/30 p-4 rounded-xl border">
        <div className="flex items-center gap-2 shrink-0">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-bold uppercase text-muted-foreground">View By:</span>
        </div>
        
        <div className="flex flex-wrap gap-2 flex-1">
          <Select value={timeframe} onValueChange={(val: TimeframeType) => setTimeframe(val)}>
            <SelectTrigger className="w-[160px] font-bold">
              <SelectValue placeholder="Select Timeframe" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="tax-year">Tax Year</SelectItem>
              <SelectItem value="calendar-year">Calendar Year</SelectItem>
              <SelectItem value="month">Month</SelectItem>
              <SelectItem value="week">Week</SelectItem>
            </SelectContent>
          </Select>

          {timeframe === 'tax-year' && (
            <Select 
              value={selectedTaxYearStart.toString()} 
              onValueChange={(val) => setSelectedTaxYearStart(parseInt(val))}
            >
              <SelectTrigger className="w-[180px] font-bold">
                <Calendar className="mr-2 h-4 w-4" />
                <SelectValue placeholder="Select Year" />
              </SelectTrigger>
              <SelectContent>
                {availableYears.map(year => (
                  <SelectItem key={year} value={year.toString()} className="font-medium">
                    {year}/{year + 1}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {timeframe === 'calendar-year' && (
            <Select 
              value={baseDate.getFullYear().toString()} 
              onValueChange={(val) => setBaseDate(setYear(baseDate, parseInt(val)))}
            >
              <SelectTrigger className="w-[140px] font-bold">
                <Calendar className="mr-2 h-4 w-4" />
                <SelectValue placeholder="Select Year" />
              </SelectTrigger>
              <SelectContent>
                {availableYears.map(year => (
                  <SelectItem key={year} value={year.toString()} className="font-medium">
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {timeframe === 'month' && (
            <div className="flex gap-2">
              <Select 
                value={baseDate.getMonth().toString()} 
                onValueChange={(val) => setBaseDate(setMonth(baseDate, parseInt(val)))}
              >
                <SelectTrigger className="w-[140px] font-bold">
                  <SelectValue placeholder="Month" />
                </SelectTrigger>
                <SelectContent>
                  {months.map((month, i) => (
                    <SelectItem key={month} value={i.toString()}>{month}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select 
                value={baseDate.getFullYear().toString()} 
                onValueChange={(val) => setBaseDate(setYear(baseDate, parseInt(val)))}
              >
                <SelectTrigger className="w-[100px] font-bold">
                  <SelectValue placeholder="Year" />
                </SelectTrigger>
                <SelectContent>
                  {availableYears.map(year => (
                    <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {timeframe === 'week' && (
            <div className="w-[200px]">
              <DatePicker 
                date={baseDate} 
                setDate={(d) => d && setBaseDate(d)} 
                placeholder="Select week starting..."
              />
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-l-4 border-l-green-500 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
              <ArrowUpCircle className="h-3 w-3 text-green-600" /> Total Income
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-green-700">£{stats.totalIncome.toFixed(2)}</div>
            <p className="text-[10px] text-muted-foreground mt-1 font-medium">Gross earnings for selected period</p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-red-500 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
              <ArrowDownCircle className="h-3 w-3 text-red-600" /> Total Expenditure
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-red-700">£{stats.totalExpenditure.toFixed(2)}</div>
            <p className="text-[10px] text-muted-foreground mt-1 font-medium">Business costs for selected period</p>
          </CardContent>
        </Card>

        <Card className={cn("border-l-4 shadow-sm", stats.netProfit >= 0 ? "border-l-blue-500" : "border-l-orange-500")}>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
              <Calculator className="h-3 w-3 text-blue-600" /> Net Profit
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className={cn("text-3xl font-black", stats.netProfit >= 0 ? "text-blue-700" : "text-orange-700")}>
              £{stats.netProfit.toFixed(2)}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1 font-medium">Income minus expenditure</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="income" className="w-full">
        <TabsList className="grid w-full grid-cols-3 h-12">
          <TabsTrigger value="income" className="font-bold">Income History</TabsTrigger>
          <TabsTrigger value="expenditure" className="font-bold">Expenditure History</TabsTrigger>
          <TabsTrigger value="unpaid" className="font-bold">
            Unpaid {unpaidLessons.length > 0 && <Badge className="ml-2 bg-orange-500">{unpaidLessons.length}</Badge>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="income" className="mt-6 space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Coins className="h-5 w-5 text-green-600" /> Income by Category
                </CardTitle>
                <CardDescription>Breakdown of your top earning categories.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {stats.chartData.length === 0 ? (
                    <p className="text-center py-8 text-muted-foreground italic">No income data to summarize.</p>
                  ) : (
                    stats.chartData.slice(0, 5).map((item, index) => (
                      <div key={item.name} className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-muted">
                        <div className="flex items-center gap-3">
                          <div className="h-3 w-3 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                          <span className="font-bold text-sm">{item.name}</span>
                        </div>
                        <span className="font-black text-green-600">£{item.value.toFixed(2)}</span>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <PieChartIcon className="h-5 w-5 text-blue-600" /> Revenue Distribution
                </CardTitle>
                <CardDescription>Visual representation of your income sources.</CardDescription>
              </CardHeader>
              <CardContent className="h-[300px]">
                {stats.chartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-muted-foreground italic">No data available.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={stats.chartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {stats.chartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <RechartsTooltip 
                        formatter={(value: number) => `£${value.toFixed(2)}`}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Legend verticalAlign="bottom" height={36}/>
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <Collapsible open={isIncomeLogExpanded} onOpenChange={setIsIncomeLogExpanded}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div className="space-y-1.5">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <ArrowUpCircle className="h-5 w-5 text-green-600" /> Income Log
                  </CardTitle>
                  <CardDescription>All payments received in the selected period.</CardDescription>
                </div>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm" className="w-9 p-0">
                    {isIncomeLogExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    <span className="sr-only">Toggle</span>
                  </Button>
                </CollapsibleTrigger>
              </CardHeader>
              <CollapsibleContent>
                <CardContent className="p-0 border-t">
                  {filteredIncome.length === 0 ? (
                    <div className="p-12 text-center text-muted-foreground italic">No income recorded for this period.</div>
                  ) : (
                    <div className="divide-y">
                      {filteredIncome.map((tx) => (
                        <div key={tx.id} className="p-4 flex items-center justify-between hover:bg-muted/30 transition-colors group">
                          <div className="flex items-center gap-4">
                            <div className={cn(
                              "h-10 w-10 rounded-full flex items-center justify-center shrink-0",
                              tx.type === 'package' ? "bg-purple-100 text-purple-700" : 
                              tx.type === 'additional' ? "bg-amber-100 text-amber-700" : "bg-green-100 text-green-700"
                            )}>
                              {tx.type === 'package' ? <Wallet className="h-5 w-5" /> : 
                               tx.type === 'additional' ? <Coins className="h-5 w-5" /> : <PoundSterling className="h-5 w-5" />}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-sm truncate">{tx.student_name}</p>
                              <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-tight">
                                {tx.category} • {format(new Date(tx.date), "MMM d, yyyy")}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <p className="font-black text-lg text-green-600">+£{tx.amount.toFixed(2)}</p>
                            </div>
                            
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button 
                                  variant="ghost" 
                                  size="icon" 
                                  className="h-8 w-8 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Remove Income Entry?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    {tx.type === 'lesson' 
                                      ? "This will mark the lesson as unpaid. It will reappear in your outstanding payments list."
                                      : tx.type === 'package'
                                      ? "This will reverse the credit deduction and return the hours to the student's package balance."
                                      : "This will permanently delete this income record."}
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction 
                                    onClick={() => handleDeleteIncome(tx)}
                                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  >
                                    Confirm
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        </TabsContent>

        <TabsContent value="expenditure" className="mt-6 space-y-6">
          <div className="flex justify-end">
            <Dialog open={isAddRecurringOpen} onOpenChange={setIsAddRecurringOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="font-bold">
                  <Repeat className="mr-2 h-4 w-4" /> Manage Recurring
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px] max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Recurring Expenditures</DialogTitle>
                  <CardDescription>Manage costs that repeat automatically.</CardDescription>
                </DialogHeader>
                <div className="space-y-6 py-4">
                  <div className="space-y-4">
                    <h3 className="text-sm font-bold uppercase">Active Recurring Items</h3>
                    <ManageRecurringExpenditures onUpdate={fetchData} />
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Tag className="h-5 w-5 text-red-600" /> Expenditure by Category
                </CardTitle>
                <CardDescription>Breakdown of your top business expenses.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {stats.expChartData.length === 0 ? (
                    <p className="text-center py-8 text-muted-foreground italic">No expenditure data to summarize.</p>
                  ) : (
                    stats.expChartData.slice(0, 5).map((item, index) => (
                      <div key={item.name} className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-muted">
                        <div className="flex items-center gap-3">
                          <div className="h-3 w-3 rounded-full" style={{ backgroundColor: EXP_COLORS[index % EXP_COLORS.length] }} />
                          <span className="font-bold text-sm">{item.name}</span>
                        </div>
                        <span className="font-black text-red-600">£{item.value.toFixed(2)}</span>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <PieChartIcon className="h-5 w-5 text-blue-600" /> Expense Distribution
                </CardTitle>
                <CardDescription>Visual representation of your business costs.</CardDescription>
              </CardHeader>
              <CardContent className="h-[300px]">
                {stats.expChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-muted-foreground italic">No data available.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={stats.expChartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {stats.expChartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={EXP_COLORS[index % EXP_COLORS.length]} />
                        ))}
                      </Pie>
                      <RechartsTooltip 
                        formatter={(value: number) => `£${value.toFixed(2)}`}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Legend verticalAlign="bottom" height={36}/>
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <Collapsible open={isExpenditureLogExpanded} onOpenChange={setIsExpenditureLogExpanded}>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div className="space-y-1.5">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <ArrowDownCircle className="h-5 w-5 text-red-600" /> Expenditure Log
                  </CardTitle>
                  <CardDescription>All business costs recorded in the selected period.</CardDescription>
                </div>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm" className="w-9 p-0">
                    {isExpenditureLogExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    <span className="sr-only">Toggle</span>
                  </Button>
                </CollapsibleTrigger>
              </CardHeader>
              <CollapsibleContent>
                <CardContent className="p-0 border-t">
                  {filteredExpenditure.length === 0 ? (
                    <div className="p-12 text-center text-muted-foreground italic">No expenditures recorded for this period.</div>
                  ) : (
                    <div className="divide-y">
                      {filteredExpenditure.map((tx) => (
                        <div key={tx.id} className="p-4 flex items-center justify-between hover:bg-muted/30 transition-colors">
                          <div className="flex items-center gap-4">
                            <div className="h-10 w-10 rounded-full bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                              <Tag className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-sm truncate">{tx.description}</p>
                              <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-tight">
                                {tx.category} • {format(new Date(tx.date), "MMM d, yyyy")}
                              </p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="font-black text-lg text-red-600">-£{tx.amount.toFixed(2)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        </TabsContent>

        <TabsContent value="unpaid" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Clock className="h-5 w-5 text-orange-500" /> Outstanding Payments
              </CardTitle>
              <CardDescription>Lessons marked as completed but not yet paid or covered by credit.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {unpaidLessons.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground italic">Great! No outstanding payments.</div>
              ) : (
                <div className="divide-y">
                  {unpaidLessons.map((lesson) => (
                    <div key={lesson.id} className="p-4 flex items-center justify-between hover:bg-muted/30 transition-colors">
                      <div className="flex items-center gap-4">
                        <div className="h-10 w-10 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
                          <User className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{lesson.students?.name || "Unknown"}</p>
                          <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-tight">
                            {format(new Date(lesson.start_time), "MMM d, p")}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-black text-lg text-orange-600">£{lesson.value.toFixed(2)}</p>
                        <Badge variant="destructive" className="text-[8px] h-4 px-1 uppercase font-bold">Unpaid</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Accounts;