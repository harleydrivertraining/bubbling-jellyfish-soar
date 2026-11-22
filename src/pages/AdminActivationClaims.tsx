"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { ArrowLeft, ClipboardCheck, RefreshCw, Search, User } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showError } from "@/utils/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface ActivationClaim {
  id: string;
  user_id: string;
  activationText: string;
  status: string;
  created_at: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}

const AdminActivationClaims: React.FC = () => {
  const { user, isLoading: isSessionLoading } = useSession();
  const navigate = useNavigate();
  const [claims, setClaims] = useState<ActivationClaim[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const fetchClaims = useCallback(async () => {
    if (!user) return;

    setIsLoading(true);
    try {
      const { data: adminProfile, error: roleError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (roleError) throw roleError;
      if (adminProfile?.role?.toLowerCase() !== "owner") {
        navigate("/", { replace: true });
        return;
      }

      const { data: entries, error: entriesError } = await supabase
        .rpc("get_admin_activation_entries");

      if (entriesError) throw entriesError;

      setClaims(
        (entries || []).map((entry) => ({
          id: entry.claim_id,
          user_id: entry.user_id,
          activationText: entry.activation_code,
          status: entry.status || "pending",
          created_at: entry.created_at,
          first_name: entry.first_name || null,
          last_name: entry.last_name || null,
          email: entry.email || null,
        })),
      );
    } catch (error: any) {
      console.error("Error fetching manual activation entries:", error);
      showError("Failed to load manual activation entries: " + error.message);
    } finally {
      setIsLoading(false);
    }
  }, [navigate, user]);

  useEffect(() => {
    if (!isSessionLoading) fetchClaims();
  }, [fetchClaims, isSessionLoading]);

  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`admin-activation-claims-${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "subscription_claims" },
        () => fetchClaims(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchClaims, user]);

  const filteredClaims = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();
    if (!search) return claims;

    return claims.filter((claim) => {
      const name = `${claim.first_name || ""} ${claim.last_name || ""}`.toLowerCase();
      return name.includes(search) || (claim.email || "").toLowerCase().includes(search) || claim.activationText.toLowerCase().includes(search);
    });
  }, [claims, searchTerm]);

  if (isSessionLoading || isLoading) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" asChild className="-ml-2">
            <Link to="/"><ArrowLeft className="mr-2 h-4 w-4" /> Back</Link>
          </Button>
          <div>
            <h1 className="text-3xl font-black tracking-tight flex items-center gap-3">
              <ClipboardCheck className="h-8 w-8 text-primary" />
              Manual Activation Entries
            </h1>
            <p className="text-sm text-muted-foreground mt-1">Activation text submitted by users for review.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={fetchClaims} className="font-bold">
          <RefreshCw className="mr-2 h-4 w-4" /> Refresh
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle>Submitted References</CardTitle>
              <CardDescription>{claims.length} activation {claims.length === 1 ? "entry" : "entries"} found.</CardDescription>
            </div>
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search user, email, or text..."
                className="pl-9"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredClaims.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground">
              <ClipboardCheck className="h-12 w-12 mx-auto mb-4 opacity-20" />
              <p>{claims.length === 0 ? "No users have entered manual activation text." : "No entries match your search."}</p>
            </div>
          ) : (
            <div className="overflow-x-auto border-t">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>User</TableHead>
                    <TableHead>Entered Text</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Date Entered</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredClaims.map((claim) => {
                    const displayName = `${claim.first_name || "Unknown"} ${claim.last_name || "User"}`.trim();
                    return (
                      <TableRow key={claim.id} className="align-top">
                        <TableCell className="min-w-[210px]">
                          <div className="flex items-start gap-2">
                            <User className="h-4 w-4 mt-0.5 text-muted-foreground" />
                            <div>
                              <p className="font-bold">{displayName}</p>
                              <p className="text-xs text-muted-foreground break-all">{claim.email || claim.user_id}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="min-w-[280px] max-w-[520px]">
                          <p className="whitespace-pre-wrap break-words text-sm font-medium">{claim.activationText}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant={claim.status === "approved" || claim.status === "auto_approved" ? "default" : "secondary"} className="capitalize">
                            {claim.status.replace(/_/g, " ")}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap text-sm text-muted-foreground">
                          {format(new Date(claim.created_at), "MMM d, yyyy p")}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminActivationClaims;
