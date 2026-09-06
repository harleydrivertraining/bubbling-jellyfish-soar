"use client";

import React, { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Car, Star, MessageSquareQuote, Check, AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const SubmitReviewPage = () => {
  const { identifier } = useParams<{ identifier: string }>();
  const queryClient = useQueryClient();
  
  const [formData, setFormData] = useState({
    name: "",
    text: "",
    rating: 5
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  const { data: instructor, isLoading: isLoadingProfile, error: profileError } = useQuery({
    queryKey: ['public-instructor', identifier],
    queryFn: async () => {
      if (!identifier) return null;

      const { data: bySlug } = await supabase
        .from("profiles")
        .select("*")
        .eq("public_slug", identifier)
        .eq("is_public", true)
        .maybeSingle();
      
      if (bySlug) return bySlug;

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (uuidRegex.test(identifier)) {
        const { data: byId } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", identifier)
          .eq("is_public", true)
          .maybeSingle();
        
        return byId;
      }

      return null;
    },
    enabled: !!identifier
  });

  const { data: existingTestimonials = [], isLoading: isLoadingTestimonials } = useQuery({
    queryKey: ['instructor-testimonials', instructor?.id],
    queryFn: async () => {
      if (!instructor?.id) return [];
      const { data } = await supabase
        .from("profiles")
        .select("public_testimonials")
        .eq("id", instructor.id)
        .single();
      return data?.public_testimonials || [];
    },
    enabled: !!instructor?.id
  });

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    
    if (!formData.name.trim()) {
      newErrors.name = "Name is required";
    } else if (formData.name.length > 60) {
      newErrors.name = "Name must be under 60 characters";
    }
    
    if (!formData.text.trim()) {
      newErrors.text = "Review text is required";
    } else if (formData.text.length > 300) {
      newErrors.text = "Review must be under 300 characters";
    }
    
    if (formData.rating < 1 || formData.rating > 5) {
      newErrors.rating = "Please select a rating";
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const submitReviewMutation = useMutation({
    mutationFn: async () => {
      if (!instructor?.id) throw new Error("Instructor not found");
      
      const currentTestimonials = existingTestimonials || [];
      const newTestimonial = {
        name: formData.name.trim(),
        text: formData.text.trim(),
        rating: formData.rating
      };
      
      const updatedTestimonials = [...currentTestimonials, newTestimonial];
      
      const { error } = await supabase
        .from("profiles")
        .update({ public_testimonials: updatedTestimonials })
        .eq("id", instructor.id);
      
      if (error) throw error;
      return updatedTestimonials;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['public-instructor', identifier] });
      queryClient.invalidateQueries({ queryKey: ['instructor-testimonials', instructor?.id] });
    },
    onError: (error) => {
      console.error("Error submitting review:", error);
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateForm()) {
      submitReviewMutation.mutate();
    }
  };

  const handleInputChange = (field: string) => (evt: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData(prev => ({ ...prev, [field]: evt.target.value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: "" }));
    }
  };

  const handleRatingClick = (rating: number) => {
    setFormData(prev => ({ ...prev, rating }));
    if (errors.rating) {
      setErrors(prev => ({ ...prev, rating: "" }));
    }
  };

  if (isLoadingProfile) {
    return (
      <div className="min-h-screen bg-slate-50/50 pb-20">
        <div className="max-w-2xl mx-auto p-4 sm:p-8">
          <Skeleton className="h-40 w-full rounded-3xl mb-6" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (profileError || !instructor) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle className="h-16 w-16 text-muted-foreground mb-4" />
        <h1 className="text-2xl font-bold">Instructor Not Found</h1>
        <p className="text-muted-foreground mt-2">
          This instructor profile is either private or does not exist.
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/">Return to App</Link>
        </Button>
      </div>
    );
  }

  if (submitReviewMutation.isSuccess) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className="h-16 w-16 rounded-full bg-green-100 flex items-center justify-center mb-4">
          <Check className="h-8 w-8 text-green-600" />
        </div>
        <h1 className="text-2xl font-bold text-green-600">Thank You!</h1>
        <p className="text-muted-foreground mt-2">
          Your review has been submitted successfully.
        </p>
        <Button asChild className="mt-6">
          <Link to={`/instructor/${identifier}`}>Back to Profile</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/50 pb-20">
      <div className="max-w-2xl mx-auto p-4 sm:p-8">
        <div className="mb-6">
          <Button asChild variant="outline" size="sm">
            <Link to={`/instructor/${identifier}`}>← Back to Profile</Link>
          </Button>
        </div>

        <Card className="border-none shadow-sm overflow-hidden">
          <CardHeader className="bg-gradient-to-r from-amber-500 to-orange-500 text-white pb-6">
            <div className="flex items-center gap-3 mb-2">
              <Car className="h-6 w-6" />
              <CardTitle className="text-xl">Leave a Review</CardTitle>
            </div>
            <p className="text-amber-50 text-sm">
              Share your experience with {instructor.first_name} {instructor.last_name}
            </p>
          </CardHeader>
          
          <CardContent className="p-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <h3 className="font-bold text-lg mb-2 text-primary">
                  {instructor.first_name} {instructor.last_name}
                </h3>
                <p className="text-sm text-muted-foreground flex items-center gap-2">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> 
                  Professional Driving Instructor
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs">
                    {existingTestimonials.length} reviews
                  </Badge>
                </div>
              </div>

              <div className="space-y-3">
                <Label className="text-sm font-medium">
                  Your Rating <span className="text-red-500">*</span>
                </Label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => handleRatingClick(star)}
                      className="p-1 transition-transform hover:scale-110 focus:outline-none"
                    >
                      <Star
                        className={cn(
                          "h-10 w-10 transition-colors",
                          star <= formData.rating
                            ? "fill-amber-400 text-amber-400"
                            : "fill-slate-200 text-slate-300"
                        )}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-sm text-muted-foreground font-medium">
                    {formData.rating === 5 && "Excellent"}
                    {formData.rating === 4 && "Very Good"}
                    {formData.rating === 3 && "Good"}
                    {formData.rating === 2 && "Fair"}
                    {formData.rating === 1 && "Poor"}
                  </span>
                </div>
                {errors.rating && (
                  <p className="text-sm text-red-500 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> {errors.rating}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="name" className="text-sm font-medium">
                  Your Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={handleInputChange("name")}
                  placeholder="Enter your name"
                  className={cn(
                    "h-11",
                    errors.name && "border-red-500 focus:ring-red-500"
                  )}
                  maxLength={60}
                />
                {errors.name && (
                  <p className="text-sm text-red-500 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> {errors.name}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {formData.name.length}/60 characters
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="text" className="text-sm font-medium">
                  Your Review <span className="text-red-500">*</span>
                </Label>
                <Textarea
                  id="text"
                  value={formData.text}
                  onChange={handleInputChange("text")}
                  placeholder="Share your experience with this instructor..."
                  className={cn(
                    "min-h-[120px] resize-none",
                    errors.text && "border-red-500 focus:ring-red-500"
                  )}
                  maxLength={300}
                />
                {errors.text && (
                  <p className="text-sm text-red-500 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> {errors.text}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {formData.text.length}/300 characters
                </p>
              </div>

              <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                <div className="flex items-start gap-3">
                  <MessageSquareQuote className="h-5 w-5 text-blue-600 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-blue-900">Review Guidelines</p>
                    <ul className="text-xs text-blue-700 mt-1 space-y-1">
                      <li>• Be honest and respectful</li>
                      <li>• Share specific experiences</li>
                      <li>• Your name and rating will be displayed publicly</li>
                    </ul>
                  </div>
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitReviewMutation.isPending}
                className="w-full h-12 font-medium"
              >
                {submitReviewMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Submitting Review...
                  </>
                ) : (
                  "Submit Review"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default SubmitReviewPage;