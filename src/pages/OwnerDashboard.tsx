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
  ArrowLeft,  // Added ArrowLeft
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