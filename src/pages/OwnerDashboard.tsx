"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showError, showSuccess } from "@/utils/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  Users, 
  GraduationCap, 
  MessageSquare, 
  ArrowLeft, 
  ArrowRight, 
  ShieldCheck, 
  Activity, 
  Clock, 
  AlertCircle, 
  RefreshCw, 
  UserCheck, 
  Megaphone, 
  CreditCard, 
  Check, 
  X, 
  Loader2, 
  Inbox, 
  Ban, 
  UserPlus, 
  Zap, 
  Infinity, 
  ListTodo 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link, useNavigate } from "react-router-dom";
import { format, startOfWeek } from "date-fns";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import GlobalBroadcastForm from "@/components/GlobalBroadcastForm";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import DashboardTodoWidget from "@/components/DashboardTodoWidget";

interface PlatformStats {
  totalInstructors: number;
  totalStudents: number;
  openSupportRequests: number;
  activeInstructorsThisWeek: number;
}

interface PaymentClaim {
  id: string;
  stripe_session_id: string;
  created_at: string;
  user_id: string;
  status: string;
  profiles?: {
    first_name: string;
    last_name: string;
    email: string;
  };
}

interface InstructorSummary {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  updated_at: string;
  subscription_status: string;
  order_id?: string;
}

interface ActiveInstructor {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  last_active: string;
  activity_type: 'booking' | 'profile' | 'signup';
}

const OwnerDashboard: React.FC = () => {
  const { user, isLoading: isSessionLoading } = useSession();
  const navigate = useNavigate();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [pendingClaims, setPendingClaims] = useState<PaymentClaim[]>([]);
  const [newSignups, setNewSignups] = useState<InstructorSummary[]>([]);
  const [recentProMembers, setRecentProMembers] = useState<InstructorSummary[]>([]);
  const [activeInstructors, setActiveInstructors] = useState<ActiveInstructor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchOwnerData = useCallback(async () => {
      if (!user) return;
      setIsLoading(true);
  
      try {
        const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
  
        // Parallelize all independent queries
        const [
          instRes,
          studRes,
          suppRes,
          activeBookingsRes,
          recentProfilesRes,
          claimsDataRes,
          signupDataRes,
          proDataRes
        ] = await Promise.all([
          supabase.from("profiles").select("id", { count: "exact", head: true }).ilike("role", "instructor"),
          supabase.from("students").select("id", { count: "exact", head: true }),
          supabase.from("support_messages").select("id", { count: "exact", head: true }).eq("status", "open"),
          supabase.from("bookings")
            .select("user_id")
            .gte("start_time", weekStart.toISOString())
            .in("status", ["scheduled", "completed"]),
          supabase.from("profiles")
            .select("id, first_name, last_name, email, updated_at")
            .ilike("role", "instructor")
            .gte("updated_at", weekStart.toISOString())
            .order("updated_at", { ascending: false })
            .limit(20),
          supabase.from("subscription_claims")
            .select("*")
            .in("status", ["pending", "auto_approved"])
            .order("created_at", { ascending: false }),
          supabase.from("profiles")
            .select("id, first_name, last_name, email, updated_at, subscription_status")
            .ilike("role", "instructor")
            .eq("subscription_status", "unsubscribed")
            .order("updated_at", { ascending: false })
            .limit(10),
          supabase.from("profiles")
            .select("id, first_name, last_name, email, updated_at, subscription_status")
            .in("subscription_status", ["active", "lifetime"])
            .order("updated_at", { ascending: false })
            .limit(10)
        ]);
  
        // Process results
        const [instResData, studResData, suppResData, activeBookingsData, recentProfilesData, claimsDataResData, signupDataResData, proDataResData] =
          [instRes, studRes, suppRes, activeBookingsRes, recentProfilesRes, claimsDataRes, signupDataRes, proDataRes];
  
        setStats({
          totalInstructors: instResData.count ?? 0,
          totalStudents: studResData.count ?? 0,
          openSupportRequests: suppResData.count ?? 0,
          activeInstructorsThisWeek: 0 // Will calculate below
        });
  
        // Process active instructors from bookings
        const activeInstructorIds = Array.from(new Set(activeBookingsData?.map(b => b.user_id) || []));
        let activeInstructorsData: ActiveInstructor[] = [];
        
        if (activeInstructorIds.length > 0) {
          const { data: profilesData } = await supabase
            .from("profiles")
            .select("id, first_name, last_name, email, updated_at")
            .in("id", activeInstructorIds)
            .ilike("role", "instructor");
  
          activeInstructorsData = (profilesData || []).map(p => ({
            id: p.id,
            first_name: p.first_name,
            last_name: p.last_name,
            email: p.email,
            last_active: p.updated_at,
            activity_type: 'booking'
          }));
        }
  
        // Process recent profiles for fallback
        const recentProfilesDataProcessed: ActiveInstructor[] = (recentProfilesData || []).map(p => ({
          id: p.id,
          first_name: p.first_name,
          last_name: p.last_name,
          email: p.email,
          last_active: p.updated_at,
          activity_type: 'profile'
        }));
  
        // Merge: bookings take priority, then profile updates
        const mergedMap = new Map<string, ActiveInstructor>();
        activeInstructorsData.forEach(inst => mergedMap.set(inst.id, inst));
        recentProfilesDataProcessed.forEach(p => {
          if (!mergedMap.has(p.id)) {
            mergedMap.set(p.id, p);
          }
        });
  
        const mergedInstructors = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.last_active).getTime() - new Date(a.last_active).getTime()
        );
  
        // Update stats with actual count
        setStats(prev => ({
          ...prev,
          activeInstructorsThisWeek: mergedInstructors.length
        }));
        setActiveInstructors(mergedInstructors);
  
        // Process pending claims
        if (claimsDataResData && claimsDataResData.length > 0) {
          const userIds = Array.from(new Set(claimsDataResData.map(c => c.user_id)));
          const { data: profilesData } = await supabase
            .from("profiles")
            .select("id, first_name, last_name, email")
            .in("id", userIds);
  
          const profileMap = new Map(profilesData?.map(p => [p.id, p]));
          setPendingClaims(claimsDataResData.map(claim => ({
            ...claim,
            profiles: profileMap.get(claim.user_id)
          })));
        } else {
          setPendingClaims([]);
        }
  
        // Process new signups
        setNewSignups(signupDataResData || []);
  
        // Process pro members
        if (proDataResData && proDataResData.length > 0) {
          const proUserIds = proDataResData.map(p => p.id);
          const { data: proClaims } = await supabase
            .from("subscription_claims")
            .select("user_id, stripe_session_id")
            .in("user_id", proUserIds)
            .order("created_at", { ascending: false });
  
          const claimMap = new Map(proClaims?.map(c => [c.user_id, c.stripe_session_id]));
          
          setRecentProMembers(proDataResData.map(p => ({
            ...p,
            order_id: claimMap.get(p.id)
          })));
        } else {
          setRecentProMembers([]);
        }
  
      } catch (error: any) {
        console.error("Error fetching owner dashboard data:", error);
        showError("Failed to load platform statistics.");
      } finally {
        setIsLoading(false);
      }
    }, [user]);

  useEffect(() => {
    if (!isSessionLoading) fetchOwnerData();
  }, [isSessionLoading, fetchOwnerData]);

  const handleVerifyClaim = async (claim: PaymentClaim) => {
    setProcessingId(claim.id);
    try {
      await supabase
        .from("subscription_claims")
        .update({ status: 'approved' })
        .eq("id", claim.id);

      showSuccess(`Verified activation for ${claim.profiles?.first_name || 'Instructor'}.`);
      fetchOwnerData();
    } catch (err: any) {
      showError("Failed to verify: " + err.message);
    } finally {
      setProcessingId(null);
    }
  };

  const handleRevokeAccess = async (claim: PaymentClaim) => {
    setProcessingId(claim.id);
    try {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ subscription_status: 'inactive' })
        .eq("id", claim.user_id);

      if (profileError) throw profileError;

      await supabase
        .from("subscription_claims")
        .update({ status: 'rejected' })
        .eq("id", claim.id);

      showSuccess(`Revoked access for ${claim.profiles?.first_name || 'Instructor'}.`);
      fetchOwnerData();
    } catch (err: any) {
      showError("Failed to revoke: " + err.message);
    } finally {
      setProcessingId(null);
    }
  };

  if (isSessionLoading || isLoading) {
    return (
      <div className="space-y-8 p-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-6 md:grid-cols-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 w-full px-4 lg:px-8 py-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" asChild className="-ml-2">
            <Link to="/"><ArrowLeft className="mr-2 h-4 w-4" /> Back</Link>
          </Button>
          <div className="space-y-1">
            <h1 className="text-3xl font-bold flex items-center gap-2">
              <ShieldCheck className="h-8 w-8 text-primary" />
              Owner Control Panel
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Dialog open={isBroadcastOpen} onOpenChange={setIsBroadcastOpen}>
            <DialogTrigger asChild>
              <Button className="font-bold bg-primary hover:bg-primary/90">
                <Megaphone className="mr-2 h-4 w-4" /> Global Broadcast
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>Send Platform-Wide Notification</DialogTitle>
              </DialogHeader>
              <GlobalBroadcastForm onSuccess={() => setIsBroadcastOpen(false)} />
            </DialogContent>
          </Dialog>
          <Button onClick={fetchOwnerData} variant="outline" size="sm" className="font-bold"><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Activations Widget */}
        <Card className={cn(
          "border-l-4 shadow-md overflow-hidden transition-all h-full",
          pendingClaims.length > 0 ? "border-l-orange-500 bg-orange-50/30" : "border-l-muted bg-muted/5"
        )}>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <CreditCard className={cn("h-5 w-5", pendingClaims.length > 0 ? "text-orange-600" : "text-muted-foreground")} />
              Pending Verification ({pendingClaims.length})
            </CardTitle>
            <CardDescription>Verify Order IDs for instructors who activated their own accounts.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {pendingClaims.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground italic text-sm flex items-center justify-center gap-2">
                <Inbox className="h-4 w-4" /> No recent activations to verify.
              </div>
            ) : (
              <div className="divide-y divide-orange-100">
                {pendingClaims.map((claim) => (
                  <div key={claim.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-orange-100/50 transition-colors">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-orange-900">
                          {claim.profiles?.first_name} {claim.profiles?.last_name || 'Unknown Instructor'}
                        </p>
                        {claim.status === 'auto_approved' && (
                          <Badge variant="outline" className="bg-green-100 text-green-700 border-green-200 text-[9px] font-black uppercase">Auto-Active</Badge>
                        )}
                      </div>
                      <p className="text-xs text-orange-800/70 truncate">{claim.profiles?.email}</p>
                      <p className="text-[10px] font-mono text-orange-600 mt-1">Order ID: {claim.stripe_session_id}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button 
                        size="sm" 
                        className="bg-green-600 hover:bg-green-700 font-bold h-9 px-4"
                        onClick={() => handleVerifyClaim(claim)}
                        disabled={processingId === claim.id}
                      >
                        {processingId === claim.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="mr-1.5 h-4 w-4" /> Verify</>}
                      </Button>
                      <Button 
                        size="sm" 
                        variant="outline" 
                        className="border-red-200 text-red-700 hover:bg-red-50 font-bold h-9"
                        onClick={() => handleRevokeAccess(claim)}
                        disabled={processingId === claim.id}
                      >
                        {processingId === claim.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Ban className="mr-1.5 h-4 w-4" /> Revoke</>}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* To Do List Widget */}
        <div className="lg:col-span-1">
          <DashboardTodoWidget />
        </div>

        {/* Last 10 Pro Members */}
        <Card className="border-l-4 border-l-green-500 shadow-md overflow-hidden h-full">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Zap className="h-5 w-5 text-green-600" />
              Last 10 Pro Members
            </CardTitle>
            <CardDescription>The most recent instructors to upgrade to Pro or Lifetime.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {recentProMembers.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground italic text-sm">
                No Pro members found.
              </div>
            ) : (
              <ScrollArea className="h-[400px]">
                <div className="divide-y">
                  {recentProMembers.map((pro) => (
                    <div key={pro.id} className="p-4 flex items-center justify-between hover:bg-muted/30 transition-colors">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-bold truncate">{pro.first_name} {pro.last_name}</p>
                          {pro.subscription_status === 'lifetime' ? (
                            <Badge className="bg-blue-600 text-[8px] h-4 px-1"><Infinity className="h-2 w-2 mr-0.5" /> LIFETIME</Badge>
                          ) : (
                            <Badge className="bg-green-600 text-[8px] h-4 px-1"><Zap className="h-2 w-2 mr-0.5" /> PRO</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{pro.email}</p>
                        {pro.order_id && (
                          <p className="text-[9px] font-mono text-primary font-bold mt-1">ID: {pro.order_id}</p>
                        )}
                        <p className="text-[10px] text-muted-foreground mt-0.5">Updated {format(new Date(pro.updated_at), "MMM d, p")}</p>
                      </div>
                      <Button variant="ghost" size="icon" className="font-bold text-primary shrink-0 ml-2" asChild>
                        <Link to="/admin/instructors">
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <Link to="/admin/instructors" className="block group">
          <Card className="border-l-4 border-l-primary shadow-sm group-hover:shadow-md transition-all">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Total Instructors</CardTitle>
              <Users className="h-5 w-5 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-4xl font-black">{stats?.totalInstructors}</div>
            </CardContent>
          </Card>
        </Link>

        <Link to="/admin/instructors?filter=active" className="block group">
          <Card className="border-l-4 border-l-indigo-500 shadow-sm group-hover:shadow-md transition-all">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Active This Week</CardTitle>
              <Activity className="h-5 w-5 text-indigo-500" />
            </CardHeader>
            <CardContent>
              <div className="text-4xl font-black">{stats?.activeInstructorsThisWeek}</div>
              <div className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                {activeInstructors.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No activity this week</p>
                ) : (
                  <ul className="text-xs space-y-1">
                    {activeInstructors.map((instructor) => (
                      <li key={instructor.id} className="flex items-center justify-between text-muted-foreground hover:text-foreground transition-colors">
                        <span className="truncate pr-2">{instructor.first_name} {instructor.last_name}</span>
                        <span className="text-[9px] font-mono text-muted-foreground/60 whitespace-nowrap">
                          {instructor.activity_type === 'booking' ? 'Active' : 'Signed up'} · {format(new Date(instructor.last_active), "MMM d, p")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        </Link>

        <Card className="border-l-4 border-l-blue-500 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Total Students</CardTitle>
            <GraduationCap className="h-5 w-5 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-black">{stats?.totalStudents}</div>
          </CardContent>
        </Card>

        <Link to="/admin/support" className="block group">
          <Card className={cn("border-l-4 shadow-sm group-hover:shadow-md transition-all", stats?.openSupportRequests && stats.openSupportRequests > 0 ? "border-l-orange-500 bg-orange-50/30" : "border-l-green-500")}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Open Support</CardTitle>
              <MessageSquare className={cn("h-5 w-5", stats?.openSupportRequests && stats.openSupportRequests > 0 ? "text-orange-500" : "text-green-500")} />
            </CardHeader>
            <CardContent>
              <div className="text-4xl font-black">{stats?.openSupportRequests}</div>
            </CardContent>
          </Card>
        </Link>
      </div>
    </div>
  );
};

export default OwnerDashboard;