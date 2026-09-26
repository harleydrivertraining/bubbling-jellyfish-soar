"use client";

import React, { useState, useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showSuccess, showError } from "@/utils/toast";
import { Globe, ExternalLink, Copy, Loader2, ShieldCheck, Car, Upload, X, CalendarDays, MessageSquareQuote, Plus, Trash2, Code, Star } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

const testimonialSchema = z.object({
  name: z.string().trim().min(1, "Add the student's name").max(60),
  text: z.string().trim().min(1, "Add their testimonial").max(300),
  rating: z.number().min(1).max(5).optional()
});

const formSchema = z.object({
  is_public: z.boolean().default(false),
  show_availability_publicly: z.boolean().default(false),
  auto_hide_test_dates: z.boolean().default(true),
  public_slug: z.string().min(3, "Slug must be at least 3 characters").regex(/^[a-z0-9-]+$/, "Only lowercase letters, numbers, and hyphens allowed").optional().nullable().or(z.literal("")),
  public_bio: z.string().max(500, "Bio must be under 500 characters").optional().nullable().or(z.literal("")),
  logo_url: z.string().optional().nullable().or(z.literal("")),
  public_testimonials: z.array(testimonialSchema).default([]),
});

const PublicProfileSettings = () => {
  const { user } = useSession();
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      is_public: false,
      show_availability_publicly: false,
      auto_hide_test_dates: true,
      public_slug: "",
      public_bio: "",
      logo_url: "",
      public_testimonials: [],
    },
  });
  const { fields: testimonialFields, append: appendTestimonial, remove: removeTestimonial } = useFieldArray({
    control: form.control,
    name: "public_testimonials"
  });

  useEffect(() => {
    const fetchSettings = async () => {
      if (!user) return;
      
      // Using a safer select to avoid crashing if columns are missing
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      
      if (data) {
        form.reset({
          is_public: data.is_public ?? false,
          show_availability_publicly: data.show_availability_publicly ?? false,
          auto_hide_test_dates: data.auto_hide_test_dates ?? true,
          public_slug: data.public_slug || "",
          public_bio: data.public_bio || "",
          logo_url: data.logo_url || "",
          public_testimonials: Array.isArray(data.public_testimonials) ? data.public_testimonials : [],
        });
      }
      setIsLoading(false);
    };
    fetchSettings();
  }, [user, form]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      showError("Please upload an image file.");
      return;
    }

    setIsUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/logo-${Date.now()}.${fileExt}`;
      
      const { error: uploadError } = await supabase.storage
        .from('storage2')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('storage2')
        .getPublicUrl(fileName);

      form.setValue("logo_url", publicUrl);
      showSuccess("Logo uploaded! Remember to save your changes.");
    } catch (error: any) {
      console.error("Upload error:", error);
      showError("Failed to upload image: " + error.message);
    } finally {
      setIsUploading(false);
    }
  };

  const removeLogo = () => {
    form.setValue("logo_url", "");
  };

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          is_public: values.is_public,
          show_availability_publicly: values.show_availability_publicly,
          auto_hide_test_dates: values.auto_hide_test_dates,
          public_slug: values.public_slug?.trim() || null,
          public_bio: values.public_bio?.trim() || null,
          logo_url: values.logo_url || null,
          public_testimonials: values.public_testimonials,
        })
        .eq("id", user!.id);

      if (error) {
        if (error.code === '23505') throw new Error("This URL slug is already taken. Please try another.");
        if (error.message.includes("column")) throw new Error("Database update required. Please run the SQL migration provided in the chat.");
        throw error;
      }

      showSuccess("Public profile updated!");
    } catch (error: any) {
      showError(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const publicUrl = `${window.location.origin}/instructor/${form.watch("public_slug") || user?.id}`;
  const reviewLink = `${window.location.origin}/instructor/${form.watch("public_slug") || user?.id}/review`;

  const generateEmbedCode = () => {
    const slug = form.watch("public_slug") || user?.id;
    const reviewUrl = `${window.location.origin}/instructor/${slug}/review`;
    return `<!-- Reviews Widget -->
<div id="instructor-reviews-widget" data-instructor="${slug}"></div>
<script>
(function() {
  var slug = "${slug}";
  var container = document.getElementById('instructor-reviews-widget');
  var apiUrl = "${window.location.origin}/api/reviews/" + slug;
  
  fetch(apiUrl)
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (!data || !data.testimonials || data.testimonials.length === 0) {
        container.innerHTML = '<p style="color:#666;font-family:sans-serif;text-align:center;padding:20px;">No reviews yet.</p>';
        return;
      }
      var html = '<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:600px;margin:0 auto;padding:20px;">';
      html += '<h2 style="text-align:center;color:#333;">What Students Say</h2>';
      data.testimonials.forEach(function(t) {
        var stars = '';
        for (var i = 1; i <= 5; i++) {
          stars += i <= (t.rating || 5) ? '★' : '☆';
        }
        html += '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:16px;margin-bottom:12px;">';
        html += '<div style="color:#f59e0b;font-size:18px;margin-bottom:8px;">' + stars + '</div>';
        html += '<p style="color:#374151;font-style:italic;margin:0 0 8px 0;line-height:1.5;">"' + t.text + '"</p>';
        html += '<p style="color:#b45309;font-weight:bold;font-size:12px;text-transform:uppercase;margin:0;">— ' + t.name + '</p>';
        html += '</div>';
      });
      html += '<div style="text-align:center;margin-top:16px;">';
      html += '<a href="' + '${reviewUrl}' + '" style="display:inline-block;background:#3b82f6;color:white;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Leave a Review</a>';
      html += '</div></div>';
      container.innerHTML = html;
    })
    .catch(function(err) {
      container.innerHTML = '<p style="color:#666;font-family:sans-serif;text-align:center;padding:20px;">Unable to load reviews.</p>';
    });
})();
</script>`;
  };

  const generateUpcomingLessonsEmbedCode = () => {
    const slug = form.watch("public_slug") || user?.id;
    const widgetUrl = `${window.location.origin}/embed/upcoming-lessons/${slug}`;
    return `<!-- Upcoming Lessons Widget -->
<iframe
  src="${widgetUrl}"
  title="Upcoming Lessons"
  style="width:100%;min-height:420px;border:0;"
  loading="lazy"
></iframe>`;
  };

  const embedCode = generateEmbedCode();
  const upcomingLessonsEmbedCode = generateUpcomingLessonsEmbedCode();

  const copyUrl = () => {
    navigator.clipboard.writeText(publicUrl);
    showSuccess("URL copied to clipboard!");
  };

  const copyReviewLink = () => {
    navigator.clipboard.writeText(reviewLink);
    showSuccess("Review link copied to clipboard!");
  };

  const copyEmbedCode = () => {
    navigator.clipboard.writeText(embedCode);
    showSuccess("Embed code copied to clipboard!");
  };

  const copyUpcomingLessonsEmbedCode = () => {
    navigator.clipboard.writeText(upcomingLessonsEmbedCode);
    showSuccess("Upcoming lessons embed code copied to clipboard!");
  };

  if (isLoading) return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <Card className="border-none shadow-none bg-muted/30">
          <CardContent className="p-4 space-y-6">
            <div className="space-y-4">
              <Label className="text-sm font-bold uppercase text-muted-foreground">Profile Logo</Label>
              <div className="flex flex-col sm:flex-row items-center gap-6 p-4 bg-background rounded-lg border shadow-sm">
                <Avatar className="h-24 w-24 border-2 border-muted">
                  <AvatarImage src={form.watch("logo_url") || undefined} className="object-contain" />
                  <AvatarFallback className="bg-muted">
                    <Car className="h-10 w-10 text-muted-foreground/40" />
                  </AvatarFallback>
                </Avatar>
                
                <div className="flex-1 space-y-3 w-full">
                  <div className="flex flex-wrap gap-2">
                    <Button 
                      type="button" 
                      variant="outline" 
                      size="sm" 
                      className="font-bold relative"
                      disabled={isUploading}
                    >
                      {isUploading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />}
                      {form.watch("logo_url") ? "Change Logo" : "Upload Logo"}
                      <input 
                        type="file" 
                        className="absolute inset-0 opacity-0 cursor-pointer" 
                        accept="image/*"
                        onChange={handleFileUpload}
                        disabled={isUploading}
                      />
                    </Button>
                    
                    {form.watch("logo_url") && (
                      <Button 
                        type="button" 
                        variant="ghost" 
                        size="sm" 
                        className="text-destructive font-bold"
                        onClick={removeLogo}
                      >
                        <X className="h-4 w-4 mr-2" /> Remove
                      </Button>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Recommended: Square image, max 2MB. This logo will appear on your public page and student dashboard.
                  </p>
                </div>
              </div>
            </div>

            <FormField
              control={form.control}
              name="is_public"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border bg-background p-4 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base font-bold flex items-center gap-2">
                      <Globe className="h-4 w-4 text-primary" />
                      Enable Public Profile
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Allow anyone with the link to view your prices and bio.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="show_availability_publicly"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border bg-background p-4 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base font-bold flex items-center gap-2">
                      <CalendarDays className="h-4 w-4 text-green-600" />
                      Show Availability Publicly
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Display your "Available" lesson slots on your public page.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="auto_hide_test_dates"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border bg-background p-4 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base font-bold flex items-center gap-2">
                      <Car className="h-4 w-4 text-blue-600" />
                      Auto-hide Test Dates
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Automatically show dates with existing test bookings as "No Test" dates.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            {form.watch("is_public") && (
              <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="p-4 bg-primary/5 rounded-xl border border-primary/10 space-y-3">
                  <Label className="text-[10px] font-bold uppercase text-primary">Your Public URL</Label>
                  <div className="flex gap-2">
                    <Input value={publicUrl} readOnly className="bg-background font-mono text-xs" />
                    <Button type="button" variant="outline" size="icon" onClick={copyUrl}><Copy className="h-4 w-4" /></Button>
                    <Button type="button" variant="outline" size="icon" asChild>
                      <a href={publicUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a>
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-bold uppercase text-amber-600 flex items-center gap-2">
                    <Star className="h-3 w-3" /> Review Link
                  </Label>
                  <div className="flex gap-2">
                    <Input value={reviewLink} readOnly className="bg-background font-mono text-xs" />
                    <Button type="button" variant="outline" size="icon" onClick={copyReviewLink}><Copy className="h-4 w-4" /></Button>
                    <Button type="button" variant="outline" size="icon" asChild>
                      <a href={reviewLink} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a>
                    </Button>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Share this link with students to let them leave reviews.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-bold uppercase text-emerald-600 flex items-center gap-2">
                    <Code className="h-3 w-3" /> Embed Reviews Widget
                  </Label>
                  <Textarea
                    value={embedCode}
                    readOnly
                    className="bg-background font-mono text-[10px] min-h-[200px]"
                  />
                  <Button type="button" variant="outline" className="font-bold w-full" onClick={copyEmbedCode}>
                    <Copy className="h-4 w-4 mr-2" /> Copy Embed Code
                  </Button>
                  <p className="text-[10px] text-muted-foreground">
                    Paste this code on your website to display your reviews.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-bold uppercase text-blue-600 flex items-center gap-2">
                    <CalendarDays className="h-3 w-3" /> Embed Upcoming Lessons
                  </Label>
                  <Textarea
                    value={upcomingLessonsEmbedCode}
                    readOnly
                    className="bg-background font-mono text-[10px] min-h-[130px]"
                  />
                  <Button type="button" variant="outline" className="font-bold w-full" onClick={copyUpcomingLessonsEmbedCode}>
                    <Copy className="h-4 w-4 mr-2" /> Copy Lessons Embed Code
                  </Button>
                  <p className="text-[10px] text-muted-foreground">
                    Paste this code anywhere to show this profile's upcoming lesson times. Student names are hidden for privacy.
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="public_slug"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Custom URL Slug</FormLabel>
                      <FormControl>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground text-sm">/instructor/</span>
                          <Input placeholder="your-name" {...field} value={field.value || ""} />
                        </div>
                      </FormControl>
                      <FormDescription className="text-[10px]">
                        Create a memorable link (e.g., instructor-john).
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="public_bio"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Public Bio</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Tell potential students about your experience, car, and teaching style..."
                          className="min-h-[100px]"
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="space-y-4 rounded-xl border bg-background p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <Label className="flex items-center gap-2 font-bold">
                        <MessageSquareQuote className="h-4 w-4 text-primary" /> Student Testimonials
                      </Label>
                      <p className="mt-1 text-[10px] text-muted-foreground">Add up to three genuine comments to build trust on your public page.</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={testimonialFields.length >= 3}
                      onClick={() => appendTestimonial({ name: "", text: "" })}
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" /> Add
                    </Button>
                  </div>

                  {testimonialFields.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                      No testimonials added yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {testimonialFields.map((testimonial, index) => (
                        <div key={testimonial.id} className="space-y-3 rounded-lg border bg-muted/20 p-3">
                          <div className="flex items-center gap-2">
                            <FormField
                              control={form.control}
                              name={`public_testimonials.${index}.name`}
                              render={({ field }) => (
                                <FormItem className="flex-1">
                                  <FormControl><Input placeholder="Student name" {...field} /></FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                            <Button type="button" variant="ghost" size="icon" className="text-destructive" onClick={() => removeTestimonial(index)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          <FormField
                            control={form.control}
                            name={`public_testimonials.${index}.text`}
                            render={({ field }) => (
                              <FormItem>
                                <FormControl><Textarea className="min-h-20" placeholder="What did they say about learning with you?" {...field} /></FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Button type="submit" className="w-full font-bold h-12" disabled={isSubmitting || isUploading}>
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
          Save Public Profile Settings
        </Button>
      </form>
    </Form>
  );
};

export default PublicProfileSettings;