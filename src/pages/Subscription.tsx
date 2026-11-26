"use client";

import React, { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Check, ShieldCheck, Zap, Loader2, ClipboardCheck, Info, RefreshCw, Sparkles, CreditCard, ExternalLink, Globe } from "lucide-react";
import { useSession } from "@/components/auth/SessionContextProvider";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { showSuccess, showError } from "@/utils/toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate, useSearchParams } from "react-router-dom";

const PLANS = [
  {
    id: "pro_monthly",
    name: "Monthly Pro",
    price: "3.99",
    intervalLabel: "/month",
    subscriptionUrl: "https://www.paypal.com/webapps/billing/plans/subscribe?plan_id=P-8W475365B2106821DNHT2ZYA",
    description: "Full access to all professional instructor features.",
    features: [
      "Unlimited Students",
      "Full Schedule Management",
      "Progress Tracking & Reports",
      "Financial Accounts & Mileage",
      "Student App Access",
      "AI Assistant Included"
    ],
    highlight: true,
    special: false
  },
  {
    id: "black_friday_lifetime",
    name: "Black Friday Special Offer",
    price: "19.99",
    intervalLabel: "One Off Payment",
    subscriptionUrl: "https://www.paypal.com/ncp/payment/LSS5JFX83XLZA",
    description: "All professional instructor features with lifetime access.",
    features: [
      "Unlimited Students",
      "Full Schedule Management",
      "Progress Tracking & Reports",
      "Financial Accounts & Mileage",
      "Student App Access",
      "AI Assistant Included"
    ],
    highlight: true,
    special: true
  }
];

const Subscription: React.FC = () => {
  const { user, subscriptionStatus, refreshProfile } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  
  const [isActivating, setIsActivating] = useState(false);
  const [activationCode, setActivationCode] = useState("");

  const isSubscribed = subscriptionStatus === 'active' || subscriptionStatus === 'lifetime';

  // Automatically handle return from PayPal
  useEffect(() => {
    const subId = searchParams.get("subscription_id") || searchParams.get("ba_token");
    if (subId && !isSubscribed && user && !isActivating) {
      handleManualActivate(subId);
    }
  }, [searchParams, user, isSubscribed]);

  const handleManualActivate = async (code: string) => {
    if (!user?.id || !code.trim()) return;
    
    setIsActivating(true);
    try {
      // 1. Record the claim for owner verification
      const enteredCode = code.trim();
      const { error: claimError } = await supabase
        .from("subscription_claims")
        .insert({
          user_id: user.id,
          stripe_session_id: enteredCode,
          status: 'pending'
        });

      if (claimError) throw claimError;

      const { error: notificationError } = await supabase.rpc("notify_manual_activation", {
        p_activation_code: enteredCode,
      });

      if (notificationError) {
        console.error("Manual activation was recorded but the owner notification failed:", notificationError);
      }

      // Keep the submitted code recorded even if the separate profile update fails.
      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          subscription_status: 'active',
          updated_at: new Date().toISOString()
        })
        .eq("id", user.id);

      if (profileError) {
        console.error("Profile activation update failed after claim was recorded:", profileError);
        showSuccess("Your activation code was submitted for review.");
        setIsActivating(false);
        return;
      }

      const { error: codeProfileError } = await supabase
        .from("profiles")
        .update({ activation_code: enteredCode })
        .eq("id", user.id);

      if (codeProfileError) {
        console.warn("Could not copy activation code to the instructor profile:", codeProfileError);
      }

      showSuccess("Pro features activated! Welcome back.");
      await refreshProfile();
      
      // Redirect to dashboard after a short delay
      setTimeout(() => {
        navigate("/", { replace: true });
      }, 2000);
      
    } catch (error: any) {
      console.error("Activation error:", error);
      showError("Activation failed. Please try refreshing or contact support.");
      setIsActivating(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center py-6 sm:py-12 px-4 space-y-8 sm:space-y-12 pb-32">
      <div className="text-center max-w-2xl space-y-3 sm:space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/5 text-primary text-[10px] sm:text-xs font-bold uppercase tracking-wider border border-primary/10">
          <ShieldCheck className="h-3 w-3" />
          Professional Instructor Platform
        </div>
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight">
          {isSubscribed ? "You are a Pro Member" : "Upgrade to Pro"}
        </h1>
        
        {!isSubscribed && (
          <div className="bg-blue-50 border border-blue-100 p-3 rounded-xl flex items-center justify-center gap-2 text-blue-800 text-xs sm:text-sm font-bold animate-in fade-in slide-in-from-top-2 duration-500">
            <Globe className="h-4 w-4 shrink-0" />
            <p>Please complete your upgrade through a web browser at <span className="underline">app.drivinginstructorapp.uk</span></p>
          </div>
        )}

        <p className="text-sm sm:text-base text-muted-foreground font-medium px-2">
          Unlock the full power of the Driving Instructor App and manage your business like a pro.
        </p>
      </div>

      {isActivating && (
        <Card className="w-full max-w-md border-primary bg-primary/5 animate-pulse">
          <CardContent className="p-6 flex flex-col items-center text-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="font-bold">Activating your Pro account...</p>
            <p className="text-xs text-muted-foreground">Please don't close this page.</p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 sm:gap-8 md:grid-cols-2 max-w-4xl w-full">
        {PLANS.map((plan) => (
          <Card key={plan.id} className={cn(
            "relative flex flex-col transition-all duration-300 hover:shadow-xl border-2",
            plan.highlight ? "border-primary shadow-md" : "border-muted",
            isSubscribed && !plan.special && "border-green-500/50 bg-green-50/5"
          )}>
            <CardHeader className="p-5 sm:p-6">
              <div className="flex flex-col items-start">
                {plan.special && (
                  <Badge className="bg-amber-500 text-white font-black px-3 py-1 rounded-full mb-4">
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Black Friday Special
                  </Badge>
                )}
                {isSubscribed && !plan.special && (
                  <Badge className="bg-green-600 font-bold px-3 py-1 rounded-full mb-4">
                    <Zap className="h-3.5 w-3.5 mr-1.5" /> Active Plan
                  </Badge>
                )}
                <CardTitle className="text-xl sm:text-2xl font-bold">{plan.name}</CardTitle>
                <CardDescription className="text-xs sm:text-sm">{plan.description}</CardDescription>
              </div>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-3xl sm:text-4xl font-black">£{plan.price}</span>
                <span className="text-muted-foreground font-medium text-sm">{plan.intervalLabel}</span>
              </div>
            </CardHeader>

            <CardContent className="flex-1 p-5 sm:p-6 pt-0 sm:pt-0">
              <ul className="space-y-3 mb-8">
                {plan.features.map((feature, i) => (
                  <li key={i} className="flex items-start gap-3 text-xs sm:text-sm font-medium">
                    <div className="h-5 w-5 rounded-full bg-green-100 flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="h-3 w-3 text-green-600" />
                    </div>
                    {feature}
                  </li>
                ))}
              </ul>

              {(!isSubscribed || plan.special) && (
                <div className="space-y-4">
                  <Button asChild className="w-full font-black h-14 text-lg shadow-lg hover:scale-[1.02] transition-transform bg-[#0070ba] hover:bg-[#005ea6]">
                    <a href={plan.subscriptionUrl} target="_self">
                      <CreditCard className="mr-2 h-5 w-5" />
                      {plan.special ? "Get Lifetime Access" : "Subscribe with PayPal"}
                    </a>
                  </Button>
                  <p className="text-[10px] text-center text-muted-foreground italic">
                    You will be redirected to PayPal to complete your secure checkout.
                  </p>
                </div>
              )}
            </CardContent>

            {isSubscribed && !plan.special && (
              <CardFooter className="p-5 sm:p-6">
                <Button 
                  className="w-full font-bold h-12 text-lg bg-green-600 hover:bg-green-700"
                  disabled
                >
                  Current Plan
                </Button>
              </CardFooter>
            )}
          </Card>
        ))}

        {!isSubscribed && (
          <div className="space-y-4">
            <Card className="border-dashed border-2 flex flex-col justify-center p-5 sm:p-6 bg-muted/10">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-lg font-bold flex items-center gap-2">
                  <ClipboardCheck className="h-5 w-5 text-primary" />
                  Manual Activation
                </CardTitle>
                <CardDescription className="text-xs">
                  If you have an activation code or PayPal reference, enter it below to unlock your account.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="code" className="text-[10px] font-bold uppercase">Reference / Code</Label>
                  <Input 
                    id="code"
                    placeholder="Enter code..."
                    value={activationCode}
                    onChange={(e) => setActivationCode(e.target.value)}
                    className="h-10"
                  />
                </div>
                <Button 
                  variant="outline" 
                  className="w-full font-bold h-11"
                  onClick={() => handleManualActivate(activationCode)}
                  disabled={isActivating || !activationCode.trim()}
                >
                  {isActivating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Sparkles className="h-4 w-4 mr-2" />}
                  Activate Pro
                </Button>
              </CardContent>
            </Card>

            <Card className="border-dashed border-2 flex flex-col justify-center p-5 sm:p-6 bg-muted/10">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-lg font-bold flex items-center gap-2">
                  <RefreshCw className="h-5 w-5 text-primary" />
                  Refresh Status
                </CardTitle>
                <CardDescription className="text-xs">
                  Already subscribed? Click below to sync your account status.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Button 
                  variant="ghost" 
                  className="w-full font-bold h-11 border"
                  onClick={async () => {
                    setIsActivating(true);
                    await refreshProfile();
                    setIsActivating(false);
                    showSuccess("Account status refreshed.");
                  }}
                  disabled={isActivating}
                >
                  Check Status
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <div className="max-w-4xl w-full p-6 bg-blue-50/50 border border-blue-100 rounded-2xl flex items-start gap-4">
        <Info className="h-6 w-6 text-blue-600 shrink-0 mt-1" />
        <div className="space-y-1">
          <h3 className="font-bold text-blue-900">Automatic Monthly Billing</h3>
          <p className="text-sm text-blue-800/80 leading-relaxed">
            Subscriptions are handled securely via PayPal. You can cancel at any time through your PayPal account settings. Pro features will remain active until the end of your current billing period.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Subscription;