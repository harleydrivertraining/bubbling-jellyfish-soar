"use client";

import React, { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/auth/SessionContextProvider";
import { showError, showSuccess } from "@/utils/toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { KeyRound, Loader2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import type { StudentPricingOption } from "@/utils/lesson-pricing";

// Helper function to calculate age
const calculateAge = (dobString: string | null | undefined): number | null => {
  if (!dobString) return null;
  const parts = dobString.split('/');
  if (parts.length !== 3) return null;
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const year = parseInt(parts[2], 10);
  const dob = new Date(year, month, day);
  if (isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
};

const formSchema = z.object({
  name: z.string().min(2, {
    message: "Student name must be at least 2 characters.",
  }),
  date_of_birth: z.string()
    .optional()
    .nullable()
    .refine((val) => {
      if (!val) return true;
      const dateRegex = /^\d{2}\/\d{2}\/\d{4}$/;
      if (!dateRegex.test(val)) return false;
      const parts = val.split('/');
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      const year = parseInt(parts[2], 10);
      if (month < 1 || month > 12 || day < 1 || day > 31) return false;
      const date = new Date(year, month - 1, day);
      return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    }, {
      message: "Invalid date format. Please use DD/MM/YYYY.",
    }),
  driving_license_number: z.string().optional().nullable(),
  phone_number: z.string().optional().nullable(),
  full_address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(["Beginner", "Intermediate", "Advanced"], {
    message: "Please select a valid status.",
  }),
  pricing_option: z.enum(["default", "custom_1", "custom_2", "custom_3"]),
  is_past_student: z.boolean().optional(),
});

interface EditStudentFormProps {
  studentId: string;
  onStudentUpdated: () => void;
  onStudentDeleted: () => void;
  onClose: () => void;
}

const EditStudentForm: React.FC<EditStudentFormProps> = ({ studentId, onStudentUpdated, onStudentDeleted, onClose }) => {
  const { user } = useSession();
  const [isLoadingStudent, setIsLoadingStudent] = useState(true);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [pricingRates, setPricingRates] = useState<Record<StudentPricingOption, number | null>>({
    default: null,
    custom_1: null,
    custom_2: null,
    custom_3: null,
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      date_of_birth: "",
      driving_license_number: "",
      phone_number: "",
      full_address: "",
      notes: "",
      status: "Beginner",
      pricing_option: "default",
      is_past_student: false,
    },
  });

  useEffect(() => {
    const fetchStudentDetails = async () => {
      if (!user || !studentId) return;
      setIsLoadingStudent(true);
      const [{ data, error }, { data: pricingProfile }] = await Promise.all([
        supabase
          .from("students")
          .select("name, date_of_birth, driving_license_number, phone_number, full_address, notes, status, pricing_option, is_past_student, auth_user_id")
          .eq("id", studentId)
          .eq("user_id", user.id)
          .single(),
        supabase
          .from("profiles")
          .select("hourly_rate, custom_hourly_rate_1, custom_hourly_rate_2, custom_hourly_rate_3")
          .eq("id", user.id)
          .single(),
      ]);

      if (pricingProfile) {
        setPricingRates({
          default: pricingProfile.hourly_rate,
          custom_1: pricingProfile.custom_hourly_rate_1,
          custom_2: pricingProfile.custom_hourly_rate_2,
          custom_3: pricingProfile.custom_hourly_rate_3,
        });
      }

      if (error) {
        console.error("Error fetching student details:", error);
        showError("Failed to load student details: " + error.message);
        onClose();
      } else if (data) {
        const validStatuses = ["Beginner", "Intermediate", "Advanced"];
        const studentStatus = validStatuses.includes(data.status as string)
          ? data.status as "Beginner" | "Intermediate" | "Advanced"
          : "Beginner";

        const formattedDobForDisplay = data.date_of_birth
          ? `${data.date_of_birth.split('-')[2]}/${data.date_of_birth.split('-')[1]}/${data.date_of_birth.split('-')[0]}`
          : "";

        form.reset({
          name: data.name,
          date_of_birth: formattedDobForDisplay,
          driving_license_number: data.driving_license_number || "",
          phone_number: data.phone_number || "",
          full_address: data.full_address || "",
          notes: data.notes || "",
          status: studentStatus,
          pricing_option: (["default", "custom_1", "custom_2", "custom_3"] as const).includes(data.pricing_option)
            ? data.pricing_option
            : "default",
          is_past_student: data.is_past_student,
        });
        setAuthUserId(data.auth_user_id);
      }
      setIsLoadingStudent(false);
    };

    fetchStudentDetails();
  }, [studentId, user, form, onClose]);

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    if (!user) {
      showError("You must be logged in to update a student.");
      return;
    }

    const formattedDobForSupabase = values.date_of_birth
      ? `${values.date_of_birth.split('/')[2]}-${values.date_of_birth.split('/')[1]}-${values.date_of_birth.split('/')[0]}`
      : null;

    const { data: savedStudent, error } = await supabase
      .from("students")
      .update({
        name: values.name,
        date_of_birth: formattedDobForSupabase,
        driving_license_number: values.driving_license_number,
        phone_number: values.phone_number,
        full_address: values.full_address,
        notes: values.notes,
        status: values.status,
        pricing_option: values.pricing_option,
        is_past_student: values.is_past_student,
      })
      .eq("id", studentId)
      .eq("user_id", user.id)
      .select("pricing_option")
      .single();

    if (error) {
      console.error("Error updating student:", error);
      showError("Failed to update student: " + error.message);
    } else if (savedStudent?.pricing_option !== values.pricing_option) {
      showError("The student pricing option could not be saved.");
    } else {
      showSuccess("Student updated successfully!");
      onStudentUpdated();
    }
  };

  const handleResetPassword = async () => {
    if (!authUserId) return;
    if (newPassword.length < 6) {
      showError("Password must be at least 6 characters.");
      return;
    }

    setIsResettingPassword(true);
    try {
      const { data, error } = await supabase.rpc("instructor_change_student_password", {
        target_user_id: authUserId,
        new_password: newPassword,
      });

      if (error) throw error;

      if (data && data.success === false) {
        throw new Error(data.error || "Failed to reset password.");
      }

      showSuccess("Student password updated successfully!");
      setNewPassword("");
    } catch (error: any) {
      console.error("Error resetting student password:", error);
      showError(error.message || "Failed to reset student password.");
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleDelete = async () => {
    if (!user) {
      showError("You must be logged in to delete a student.");
      return;
    }

    const { error } = await supabase
      .from("students")
      .delete()
      .eq("id", studentId)
      .eq("user_id", user.id);

    if (error) {
      console.error("Error deleting student:", error);
      showError("Failed to delete student: " + error.message);
    } else {
      showSuccess("Student deleted successfully!");
      onStudentDeleted();
    }
  };

  if (isLoadingStudent) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Student Name</FormLabel>
                <FormControl>
                  <Input placeholder="John Doe" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="grid grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="date_of_birth"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Date of Birth</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., 15/01/2000" {...field} value={field.value || ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormItem>
              <FormLabel>Current Age</FormLabel>
              <div className="flex h-10 w-full items-center rounded-md border border-input bg-background px-3 py-2 text-sm text-muted-foreground">
                {calculateAge(form.watch("date_of_birth")) !== null
                  ? `${calculateAge(form.watch("date_of_birth"))} years`
                  : "N/A"}
              </div>
            </FormItem>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="driving_license_number"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Driving License Number</FormLabel>
                  <FormControl>
                    <Input placeholder="ABC12345DEF" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="phone_number"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phone Number</FormLabel>
                  <FormControl>
                    <Input placeholder="+1 (555) 123-4567" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="full_address"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Full Address</FormLabel>
                <FormControl>
                  <Input placeholder="123 Main St, Anytown, USA" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="notes"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Any Notes</FormLabel>
                <FormControl>
                  <Textarea placeholder="e.g., prefers morning lessons" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="status"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Status</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a status" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="Beginner">Beginner</SelectItem>
                    <SelectItem value="Intermediate">Intermediate</SelectItem>
                    <SelectItem value="Advanced">Advanced</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="pricing_option"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Lesson Price</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a lesson price" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="default">
                      Default rate{pricingRates.default != null ? ` (£${pricingRates.default.toFixed(2)}/hr)` : ""}
                    </SelectItem>
                    <SelectItem value="custom_1">
                      Custom rate 1{pricingRates.custom_1 != null ? ` (£${pricingRates.custom_1.toFixed(2)}/hr)` : " (not set)"}
                    </SelectItem>
                    <SelectItem value="custom_2">
                      Custom rate 2{pricingRates.custom_2 != null ? ` (£${pricingRates.custom_2.toFixed(2)}/hr)` : " (not set)"}
                    </SelectItem>
                    <SelectItem value="custom_3">
                      Custom rate 3{pricingRates.custom_3 != null ? ` (£${pricingRates.custom_3.toFixed(2)}/hr)` : " (not set)"}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <FormDescription>Choose the hourly rate used for this student&apos;s lessons.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="is_past_student"
            render={({ field }) => (
              <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                <div className="space-y-0.5">
                  <FormLabel>Mark as Past Student</FormLabel>
                  <FormDescription>
                    Toggle to mark this student as a past student. Past students can be hidden from the main list.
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

          <div className="flex gap-2">
            <Button type="submit" className="flex-1">Update Student</Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="destructive" className="flex-1 font-bold">Delete Student</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete this student.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </form>
      </Form>

      {authUserId && (
        <div className="border-t pt-6 space-y-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" />
            Reset Student Password
          </h3>
          <p className="text-xs text-muted-foreground">
            This student has an active login account. You can set a new password for them below.
          </p>
          <div className="space-y-2">
            <Label>New Password</Label>
            <div className="flex gap-2">
              <Input
                type="password"
                placeholder="••••••••"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isResettingPassword}
              />
              <Button
                type="button"
                onClick={handleResetPassword}
                disabled={isResettingPassword || newPassword.length < 6}
                className="font-bold shrink-0"
              >
                {isResettingPassword ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Resetting...
                  </>
                ) : (
                  "Reset Password"
                )}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Must be at least 6 characters.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default EditStudentForm;