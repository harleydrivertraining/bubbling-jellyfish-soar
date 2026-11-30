import { supabase } from "@/integrations/supabase/client";
import { calculateLessonPrice, type StudentPricingOption } from "@/utils/lesson-pricing";
import {
  format,
  addDays, 
  subDays,
  startOfTomorrow, 
  startOfYesterday,
  setHours, 
  setMinutes, 
  addMinutes, 
  nextDay, 
  previousDay,
  parse, 
  isValid, 
  setMonth, 
  setDate,
  startOfDay,
  endOfDay,
  isBefore,
  addYears,
  parseISO,
  addWeeks,
  isSameDay,
  isToday,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  differenceInMinutes
} from "date-fns";

export interface AIResponse {
  success: boolean;
  message: string;
  actionTaken?: string;
  newContext?: any;
}

interface Student {
  id: string;
  name: string;
  auth_user_id: string | null;
}

/**
 * Helper to resolve a student from input string, handling ambiguity
 */
const resolveStudentFromInput = (input: string, students: Student[]) => {
  const cleanInput = input.toLowerCase().trim();
  if (!cleanInput) return { student: null, ambiguous: false };

  // 1. Try exact full name match
  const exactMatches = students.filter(s => s.name.toLowerCase() === cleanInput);
  if (exactMatches.length === 1) return { student: exactMatches[0], ambiguous: false };

  // 2. Try matching full name within the input string
  const sortedStudents = [...students].sort((a, b) => b.name.length - a.name.length);
  const containedMatches = sortedStudents.filter(s => cleanInput.includes(s.name.toLowerCase()));
  if (containedMatches.length === 1) return { student: containedMatches[0], ambiguous: false };
  if (containedMatches.length > 1) return { student: null, ambiguous: true, options: containedMatches };

  // 3. Try matching first name
  const firstNames = students.filter(s => {
    const firstName = s.name.split(' ')[0].toLowerCase();
    const regex = new RegExp(`\\b${firstName}\\b`, 'i');
    return regex.test(cleanInput);
  });

  if (firstNames.length === 1) return { student: firstNames[0], ambiguous: false };
  if (firstNames.length > 1) return { student: null, ambiguous: true, options: firstNames };

  // 4. Fallback: partial match
  const partials = students.filter(s => s.name.toLowerCase().includes(cleanInput));
  if (partials.length === 1) return { student: partials[0], ambiguous: false };
  if (partials.length > 1) return { student: null, ambiguous: true, options: partials };

  return { student: null, ambiguous: false };
};

/**
 * Helper to parse date and time from natural language
 */
const parseDateTime = (input: string): { date: Date; timeProvided: boolean } => {
  const now = new Date();
  let targetDate = startOfDay(now);
  let timeProvided = false;
  
  if (input.includes("tomorrow")) {
    targetDate = startOfTomorrow();
  } else if (input.includes("yesterday")) {
    targetDate = startOfYesterday();
  } else if (input.includes("last ")) {
    const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const dayIndex = days.findIndex(d => input.includes("last " + d));
    if (dayIndex !== -1) {
      targetDate = previousDay(now, dayIndex as any);
    }
  } else {
    const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const dayIndex = days.findIndex(d => input.includes(d));
    if (dayIndex !== -1) {
      targetDate = nextDay(now, dayIndex as any);
    } else {
      const dateMatch = input.match(/(\d{1,2})(?:st|nd|rd|th)?(?:\/|\s+)(\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i) ||
                        input.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})/i);
      
      if (dateMatch) {
        let day: number;
        let monthStr: string;

        if (isNaN(parseInt(dateMatch[1]))) {
          monthStr = dateMatch[1].toLowerCase();
          day = parseInt(dateMatch[2]);
        } else {
          day = parseInt(dateMatch[1]);
          monthStr = dateMatch[2].toLowerCase();
        }

        let month = isNaN(parseInt(monthStr)) 
          ? ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(monthStr.substring(0, 3)) 
          : parseInt(monthStr) - 1;
        
        if (month !== -1) {
          targetDate = setMonth(setDate(targetDate, day), month);
          const sixMonthsAgo = subDays(now, 180);
          if (isBefore(targetDate, sixMonthsAgo) && (input.includes("book") || input.includes("add") || input.includes("create"))) {
            targetDate = addYears(targetDate, 1);
          }
        }
      }
    }
  }

  let finalTime = targetDate;
  const timeMatch = input.match(/(?:at\s+)(\d+)(?:[:.](\d+))?\s*(am|pm)?/i) || 
                    input.match(/(\d+)(?:[:.](\d+))?\s*(am|pm)/i) ||
                    input.match(/(\d+)[:.](\d+)/i);

  if (timeMatch) {
    timeProvided = true;
    let hoursStr = timeMatch[1];
    let minsStr = timeMatch[2];
    let ampm = timeMatch[3]?.toLowerCase();

    let hours = parseInt(hoursStr);
    const mins = minsStr ? parseInt(minsStr) : 0;
    
    if (ampm === "pm" && hours < 12) hours += 12;
    if (ampm === "am" && hours === 12) hours = 0;
    if (!ampm && !minsStr && hours > 0 && hours < 8) hours += 12; 
    
    finalTime = setHours(setMinutes(targetDate, mins), hours);
  } else {
    finalTime = startOfDay(targetDate);
  }

  return { date: finalTime, timeProvided };
};

/**
 * Helper to extract multiple times from a string
 */
const extractMultipleTimes = (input: string, baseDate: Date): Date[] => {
  const timeRegex = /(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/gi;
  const results: Date[] = [];
  let match;

  while ((match = timeRegex.exec(input)) !== null) {
    let hours = parseInt(match[1]);
    const mins = match[2] ? parseInt(match[2]) : 0;
    const ampm = match[3]?.toLowerCase();

    if (ampm === "pm" && hours < 12) hours += 12;
    if (ampm === "am" && hours === 12) hours = 0;
    if (!ampm && !match[2] && hours > 0 && hours < 8) hours += 12;

    const date = new Date(baseDate);
    date.setHours(hours, mins, 0, 0);
    results.push(date);
  }

  return results;
};

const isAvailabilityQueryInput = (input: string): boolean => {
  const normalized = input
    .replace(/[’']/g, "'")
    .replace(/\b(?:availibility|availabilty)\b/g, "availability")
    .replace(/\bavaiable\b/g, "available")
    .replace(/\s+/g, " ")
    .trim();

  const hasAvailabilityWord = /\b(free|available|availability|open|opening|openings|vacant|vacancy|vacancies|unbooked|bookable|gap|gaps|clear)\b/.test(normalized);
  const hasSpaceWord = /\b(space|spaces|slot|slots|lesson|lessons|appointment|appointments|time|times|gap|gaps|window|windows|availability|opening|openings|vacancy|vacancies)\b/.test(normalized);
  const hasExplicitAvailabilityNoun = /\b(space|spaces|slot|slots|gap|gaps|opening|openings|vacancy|vacancies|availability)\b/.test(normalized);
  const hasQueryWord = /\b(when|what|which|where|show|list|find|check|tell|give|have|has|got|any|next|nearest|earliest|soonest|upcoming|remaining|left|there|can|could|would|do|am|is|are)\b/.test(normalized);
  const hasDateOrDuration = /\b(today|tomorrow|tonight|week|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|hour|hours|hr|hrs|minute|minutes|min|mins)\b|\b\d+(?:\.\d+)?[- ]*(?:h|hr|hrs|hours?|m|min|mins|minutes?)\b/.test(normalized);
  const commonPhrase = /\b(next|earliest|soonest)\s+(?:free|available|open|bookable)?\s*(?:space|slot|lesson|appointment|time|gap|opening)\b|\bwhen(?:'s| is| am| are| do| can| could).*\b(free|available|open)\b|\bdo (?:i|we) have\b|\b(?:when|where|what time).*\bfit\b|\bdiary\s+(?:is\s+)?clear\b|\b(?:when|where|find|show).*\b(?:hour|hr|minute|min)\b.*\blesson\b|\bdo (?:i|we) have\s+(?:an?|one|two|three|four|\d+(?:\.\d+)?)\s*(?:hour|hr|minute|min)/.test(normalized);

  return /^(?:free|available|availability|openings?|gaps?|slots?)\??$/.test(normalized) ||
    commonPhrase ||
    (hasAvailabilityWord && (hasSpaceWord || hasQueryWord || hasDateOrDuration)) ||
    (hasExplicitAvailabilityNoun && hasQueryWord);
};

const getRequestedDuration = (input: string): number | null => {
  const normalized = input.replace(/[–—]/g, "-").toLowerCase();
  if (/\b(?:an?\s+)?hour\s+and\s+(?:a\s+)?half\b|\bone\s+and\s+(?:a\s+)?half\b/.test(normalized)) return 90;
  if (/\b(?:an?\s+)?half[- ]hour\b|\bhalf\s+an?\s+hour\b/.test(normalized)) return 30;

  const numericMatch = normalized.match(/\b(\d+(?:\.\d+)?)\s*[- ]?\s*(hours?|hrs?|h|minutes?|mins?|m)\b/);
  if (numericMatch) {
    const value = parseFloat(numericMatch[1]);
    return Math.round(numericMatch[2].startsWith("h") ? value * 60 : value);
  }

  const wordHours: Record<string, number> = { one: 60, two: 120, three: 180, four: 240 };
  const wordMatch = normalized.match(/\b(one|two|three|four)[- ]hour\b/);
  return wordMatch ? wordHours[wordMatch[1]] : null;
};

const formatDuration = (minutes: number): string => {
  if (minutes < 60) return `${minutes} minute`;
  if (minutes % 60 === 0) return `${minutes / 60} hour`;
  return `${Number((minutes / 60).toFixed(2))} hour`;
};

export const processAICommand = async (text: string, userId: string, context?: any): Promise<AIResponse> => {
  try {
    const input = text.toLowerCase();

    if (input === "cancel" || input === "stop" || input === "nevermind") {
      return { success: true, message: "Okay, I've cancelled that action.", newContext: null };
    }

    const [studentsRes, topicsRes, carsRes, todosRes] = await Promise.all([
      supabase.from("students").select("id, name, auth_user_id").eq("user_id", userId),
      supabase.from("progress_topics").select("id, name").or(`user_id.eq.${userId},is_default.eq.true`),
      supabase.from("cars").select("id, make, model, initial_mileage").eq("user_id", userId),
      supabase.from("instructor_todos").select("*").eq("user_id", userId)
    ]);

    const students = studentsRes.data || [];
    const topics = topicsRes.data || [];
    const cars = carsRes.data || [];
    const todos = todosRes.data || [];

    // --- CONTEXT HANDLING ---
    if (context?.pendingTodo) {
      const task = text.trim();
      const { error } = await supabase.from("instructor_todos").insert({ user_id: userId, task });
      if (error) return { success: false, message: "Failed to add task: " + error.message };
      return { success: true, message: `Added "**${task}**" to your to do list.`, actionTaken: "add_todo", newContext: null };
    }

    if (context?.pendingStudent) {
      const data = { ...context.pendingStudent };
      const step = data.step;

      if (step === 'name') {
        data.name = text.trim();
        data.step = 'dob';
        return { success: true, message: `Got it, adding **${data.name}**. What is their date of birth? (e.g. 15/01/2000)`, newContext: { pendingStudent: data } };
      }

      if (step === 'dob') {
        const { date } = parseDateTime(input);
        data.dob = format(date, "yyyy-MM-dd");
        data.step = 'address';
        return { success: true, message: `Understood. What is their home address? (Type 'skip' to leave blank)`, newContext: { pendingStudent: data } };
      }

      if (step === 'address') {
        data.address = input === 'skip' ? null : text.trim();
        data.step = 'license';
        return { success: true, message: `And finally, what is their driving license number? (Type 'skip' to leave blank)`, newContext: { pendingStudent: data } };
      }

      if (step === 'license') {
        data.license = input === 'skip' ? null : text.trim();
        
        const { error } = await supabase.from("students").insert({
          user_id: userId,
          name: data.name,
          date_of_birth: data.dob,
          full_address: data.address,
          driving_license_number: data.license,
          status: "Beginner"
        });

        if (error) return { success: false, message: "Failed to add student: " + error.message };
        return { success: true, message: `Success! I've added **${data.name}** to your student list with all the details provided.`, actionTaken: "add_student", newContext: null };
      }
    }

    if (context?.pendingBooking) {
      const data = { ...context.pendingBooking };
      const step = data.step;

      if (step === 'student') {
        const { student, ambiguous, options } = resolveStudentFromInput(text, students);
        if (ambiguous) {
          return { 
            success: true, 
            message: `I found multiple students matching that name: **${options.map(o => o.name).join(', ')}**. Which one did you mean?`,
            newContext: context 
          };
        }
        if (!student) return { success: false, message: "I couldn't find a student with that name. Please try again or type 'cancel'.", newContext: context };
        
        data.student_id = student.id;
        data.student_name = student.name;
        data.step = 'date';
        return { success: true, message: `Got it, a lesson for **${student.name}**. What date would you like to make the booking for?`, newContext: { pendingBooking: data } };
      }

      if (step === 'date') {
        const { date } = parseDateTime(input);
        data.date = format(date, "yyyy-MM-dd");
        data.step = 'type_length';
        return { success: true, message: `Understood, for **${format(date, "do MMMM")}**. What lesson type or length is it? (e.g., '1 hour lesson' or '2 hour driving test')`, newContext: { pendingBooking: data } };
      }

      if (step === 'type_length') {
        let durationMins = 60;
        const durationMatch = input.match(/(\d+(?:\.\d+)?)\s*(hour|hr|min|minute)s?/i);
        if (durationMatch) {
          const val = parseFloat(durationMatch[1]);
          const unit = durationMatch[2].toLowerCase();
          durationMins = (unit.startsWith('h')) ? val * 60 : val;
        }

        let lessonType = data.lesson_type || "Driving lesson";
        if (input.includes("test")) lessonType = "Driving Test";
        else if (input.includes("personal")) lessonType = "Personal";
        else if (input.includes("gap") || input.includes("available") || input.includes("space")) lessonType = "Availability";

        data.lesson_type = lessonType;
        data.duration_mins = durationMins;
        data.step = 'time';
        return { success: true, message: `Okay, a **${durationMins >= 60 ? (durationMins/60) + ' hour' : durationMins + ' min'} ${lessonType.toLowerCase()}**. And what time would you like the booking to start?`, newContext: { pendingBooking: data } };
      }

      if (step === 'time') {
        const { date, timeProvided } = parseDateTime(input);
        if (!timeProvided) return { success: false, message: "I didn't catch a specific time. Could you please tell me what time the lesson starts?", newContext: context };
        
        const finalStart = new Date(data.date);
        finalStart.setHours(date.getHours());
        finalStart.setMinutes(date.getMinutes());
        const finalEnd = addMinutes(finalStart, data.duration_mins);

        const isAvailability = data.lesson_type === "Availability";

        const { error } = await supabase.from("bookings").insert({
          user_id: userId,
          student_id: isAvailability ? null : data.student_id,
          title: isAvailability ? "Available Slot" : `${data.student_name} - ${data.lesson_type}`,
          lesson_type: data.lesson_type,
          start_time: finalStart.toISOString(),
          end_time: finalEnd.toISOString(),
          status: isAvailability ? "available" : "scheduled"
        });

        if (error) return { success: false, message: "Failed to create booking: " + error.message };
        return { success: true, message: `Success! I've created a **${data.lesson_type}** on **${format(finalStart, "do MMMM")}** at **${format(finalStart, "p")}**.`, actionTaken: "booking", newContext: null };
      }
    }

    if (context?.pendingTestResult) {
      const data = { ...context.pendingTestResult };
      const step = data.step;

      if (step === 'student') {
        const { student, ambiguous, options } = resolveStudentFromInput(text, students);
        if (ambiguous) {
          return { 
            success: true, 
            message: `I found multiple students matching that name: **${options.map(o => o.name).join(', ')}**. Which one did you mean?`,
            newContext: context 
          };
        }
        if (!student) return { success: false, message: "I couldn't find a student with that name. Please try again or type 'cancel'.", newContext: context };
        
        data.student_id = student.id;
        data.student_name = student.name;
        data.step = 'outcome';
        return { success: true, message: `Got it, a test result for **${student.name}**. Did they pass or fail?`, newContext: { pendingTestResult: data } };
      }

      if (step === 'outcome') {
        const passed = input.includes("pass");
        data.passed = passed;
        data.step = 'faults';
        if (passed) {
          data.serious_faults = 0;
          return { success: true, message: `Understood, they **passed**! How many driving faults did they have?`, newContext: { pendingTestResult: data } };
        } else {
          return { success: true, message: `Understood, they **failed**. How many driving faults and serious faults did they have? (e.g., '3 driving and 1 serious')`, newContext: { pendingTestResult: data } };
        }
      }

      if (step === 'faults') {
        const drivingMatch = input.match(/(\d+)\s*(?:driving|minor)/i) || input.match(/^\s*(\d+)\s*$/);
        const seriousMatch = input.match(/(\d+)\s*(?:serious|major)/i);
        
        data.driving_faults = drivingMatch ? parseInt(drivingMatch[1]) : 0;
        if (!data.passed) {
          data.serious_faults = seriousMatch ? parseInt(seriousMatch[1]) : 0;
        }
        
        const { error } = await supabase.from("driving_tests").insert({
          user_id: userId,
          student_id: data.student_id,
          test_date: data.date || format(new Date(), "yyyy-MM-dd"),
          passed: data.passed,
          driving_faults: data.driving_faults,
          serious_faults: data.serious_faults,
          examiner_action: input.includes("examiner action") || input.includes("intervention"),
          notes: `Added via AI Assistant`
        });

        if (error) return { success: false, message: "Failed to record test result: " + error.message };
        return { success: true, message: `Success! I've recorded the **${data.passed ? 'pass' : 'fail'}** for **${data.student_name}** with ${data.driving_faults} driving faults${data.passed ? '' : ' and ' + data.serious_faults + ' serious faults'}.`, actionTaken: "test_result", newContext: null };
      }
    }

    // --- TO DO LIST PATTERNS ---
    const isTodoKeyword = input.includes("task") || input.includes("todo") || input.includes("to-do") || input.includes("reminder") || input.includes("remind") || input.includes("forget");
    
    if ((input.includes("add") || input.includes("remind") || input.includes("forget") || input.includes("put") || input.includes("new")) && isTodoKeyword) {
      let task = null;
      const remindMatch = text.match(/(?:remind me to|don't forget to|do not forget to|remind me|reminder to)\s+(.+)/i);
      const addMatch = text.match(/(?:add|put|create)(?:\s+a)?(?:\s+new)?(?:\s+task|\s+todo|\s+to-do|\s+reminder)?(?:\s+called|\s+named|:)?\s+(.+?)(?:\s+to my|\s+on my|\s+in my|$)/i);
      if (remindMatch) task = remindMatch[1].trim();
      else if (addMatch) task = addMatch[1].trim();
      if (task) {
        task = task.replace(/(?:to|on|in)\s+(?:my\s+)?(?:todo|to-do|task|list|reminders?)$/i, "").trim();
        const keywords = ["task", "todo", "to-do", "reminder", "reminders"];
        if (keywords.includes(task.toLowerCase())) task = null;
      }
      if (task) {
        const { error } = await supabase.from("instructor_todos").insert({ user_id: userId, task });
        if (error) return { success: false, message: "Failed to add task: " + error.message };
        return { success: true, message: `Added "**${task}**" to your to do list.`, actionTaken: "add_todo" };
      } else {
        return { success: true, message: "Sure! What task would you like to add to your list?", newContext: { pendingTodo: { step: 'task' } } };
      }
    }

    if ((input.includes("complete") || input.includes("finish") || input.includes("mark") || input.includes("set")) && isTodoKeyword) {
      const searchArea = input.replace(/complete|finish|mark|set|task|todo|to-do|reminder|as|done|completed|finished/g, "").trim();
      if (searchArea) {
        const matchedTodo = todos.find(t => t.task.toLowerCase().includes(searchArea));
        if (matchedTodo) {
          const { error } = await supabase.from("instructor_todos").update({ completed: true }).eq("id", matchedTodo.id);
          if (error) return { success: false, message: "Failed to update task." };
          return { success: true, message: `Marked "**${matchedTodo.task}**" as completed.`, actionTaken: "complete_todo" };
        }
      }
    }

    if ((input.includes("delete") || input.includes("remove")) && isTodoKeyword) {
      if (input.includes("all") || input.includes("everything") || input.includes("list")) {
        const { error } = await supabase.from("instructor_todos").delete().eq("user_id", userId);
        if (error) return { success: false, message: "Failed to clear your list." };
        return { success: true, message: "I've cleared all tasks from your to do list.", actionTaken: "clear_todos" };
      }
      const searchArea = input.replace(/delete|remove|task|todo|to-do|reminder/g, "").trim();
      if (searchArea) {
        const matchedTodo = todos.find(t => t.task.toLowerCase().includes(searchArea));
        if (matchedTodo) {
          const { error } = await supabase.from("instructor_todos").delete().eq("id", matchedTodo.id);
          if (error) return { success: false, message: "Failed to delete task." };
          return { success: true, message: `Removed "**${matchedTodo.task}**" from your list.`, actionTaken: "delete_todo" };
        }
      }
    }

    if ((input.includes("what") || input.includes("show") || input.includes("list")) && (input.includes("tasks") || input.includes("todo") || input.includes("to-do") || input.includes("reminders"))) {
      const active = todos.filter(t => !t.completed);
      if (active.length === 0) return { success: true, message: "Your to do list is empty! You're all caught up." };
      const list = active.map((t, i) => `${i + 1}. ${t.task}`).join("\n");
      return { success: true, message: `Here are your active tasks:\n\n${list}`, actionTaken: "list_todos" };
    }

    // --- DRIVING TEST RESULTS ---
    const isTestKeyword = input.includes("test result") || input.includes("driving test") || input.includes("test record");
    const isOutcomeKeyword = input.includes("passed") || input.includes("failed") || input.includes("pass") || input.includes("fail");

    if (isTestKeyword || isOutcomeKeyword) {
      const { student, ambiguous, options } = resolveStudentFromInput(input, students);
      const { date } = parseDateTime(input);
      if (ambiguous) {
        return { 
          success: true, 
          message: `I found multiple students matching that name: **${options.map(o => o.name).join(', ')}**. Which one did you mean?`, 
          newContext: { pendingTestResult: { step: 'student', date: format(date, "yyyy-MM-dd") } } 
        };
      }
      const passed = input.includes("passed") || input.includes("pass");
      const failed = input.includes("failed") || input.includes("fail");
      const drivingMatch = input.match(/(\d+)\s*(?:driving|minor)/i);
      const seriousMatch = input.match(/(\d+)\s*(?:serious|major)/i);
      if (!student) {
        return { 
          success: true, 
          message: "Sure! I can help you record a test result. What is the student's name?", 
          newContext: { pendingTestResult: { step: 'student', date: format(date, "yyyy-MM-dd"), passed: passed || (failed ? false : undefined) } } 
        };
      }
      if (!passed && !failed) {
        return { 
          success: true, 
          message: `Got it, a test result for **${student.name}**. Did they pass or fail?`, 
          newContext: { pendingTestResult: { step: 'outcome', student_id: student.id, student_name: student.name, date: format(date, "yyyy-MM-dd") } } 
        };
      }
      const drivingFaults = drivingMatch ? parseInt(drivingMatch[1]) : 0;
      const seriousFaults = passed ? 0 : (seriousMatch ? parseInt(seriousMatch[1]) : 0);
      if (!drivingMatch && (!passed && !seriousMatch)) {
        if (passed) {
          return { 
            success: true, 
            message: `Understood, **${student.name}** passed! How many driving faults did they have?`, 
            newContext: { pendingTestResult: { step: 'faults', student_id: student.id, student_name: student.name, date: format(date, "yyyy-MM-dd"), passed: true, serious_faults: 0 } } 
          };
        } else {
          return { 
            success: true, 
            message: `Understood, **${student.name}** failed. How many driving faults and serious faults did they have?`, 
            newContext: { pendingTestResult: { step: 'faults', student_id: student.id, student_name: student.name, date: format(date, "yyyy-MM-dd"), passed: false } } 
          };
        }
      }
      const { error } = await supabase.from("driving_tests").insert({
        user_id: userId,
        student_id: student.id,
        test_date: format(date, "yyyy-MM-dd"),
        passed: passed,
        driving_faults: drivingFaults,
        serious_faults: seriousFaults,
        examiner_action: input.includes("examiner action") || input.includes("intervention"),
        notes: `Added via AI Assistant`
      });
      if (error) return { success: false, message: "Failed to record test result: " + error.message };
      return { success: true, message: `Success! I've recorded the **${passed ? 'pass' : 'fail'}** for **${student.name}** with ${drivingFaults} driving faults${passed ? '' : ' and ' + seriousFaults + ' serious faults'}.`, actionTaken: "test_result" };
    }

    // --- BOOKING & GAPS PATTERNS ---
    const isGapKeyword = /\b(gap|gaps|available|availability|space|spaces|free slot|free slots|open slot|open slots|opening|openings|bookable)\b/.test(input);
    const isBookingAction = /\b(book|add|create|set|put|make|block)\b/.test(input);
    const isExplicitCreation = /\b(add|create|set|put|make|block)\b/.test(input);
    const isBookingTarget = input.includes("lesson") || input.includes("slot") || input.includes("test") || input.includes("appointment") || isGapKeyword;
    
    if (isBookingAction && isBookingTarget && (isExplicitCreation || !isAvailabilityQueryInput(input))) {
      const isAvailability = isGapKeyword;
      const { student, ambiguous, options } = resolveStudentFromInput(input, students);
      const { date: baseDate, timeProvided } = parseDateTime(input);
      if (ambiguous) {
        return { 
          success: true, 
          message: `I found multiple students matching that name: **${options.map(o => o.name).join(', ')}**. Which one did you mean?`, 
          newContext: { pendingBooking: { step: 'student', date: format(baseDate, "yyyy-MM-dd"), start_time: baseDate.toISOString(), lesson_type: isAvailability ? "Availability" : "Driving lesson" } } 
        };
      }
      if (isAvailability && !timeProvided) {
        return { 
          success: true, 
          message: "Sure! I can add a lesson gap for you. What date and time should it start?", 
          newContext: { pendingBooking: { step: 'date', lesson_type: "Availability" } } 
        };
      }
      if (!isAvailability && !student) {
        return { 
          success: true, 
          message: "Sure! I can help you book a lesson. What is the student's name?", 
          newContext: { pendingBooking: { step: 'student', date: format(baseDate, "yyyy-MM-dd"), start_time: baseDate.toISOString() } } 
        };
      }
      let durationMins = 60;
      const durationMatch = input.match(/(\d+(?:\.\d+)?)\s*(hour|hr|min|minute)s?/i);
      if (durationMatch) { 
        const val = parseFloat(durationMatch[1]); 
        const unit = durationMatch[2].toLowerCase(); 
        durationMins = (unit.startsWith('h')) ? val * 60 : val; 
      }
      let lessonType = isAvailability ? "Availability" : "Driving lesson";
      let status = isAvailability ? "available" : "scheduled";
      if (input.includes("test")) { 
        lessonType = "Driving Test"; 
        if (!durationMatch) durationMins = 120; 
      } else if (input.includes("personal")) {
        lessonType = "Personal";
      }
      if (!timeProvided) {
        return { 
          success: true, 
          message: `I've got the ${isAvailability ? 'gap' : 'student'}, but what date and time would you like to book?`, 
          newContext: { pendingBooking: { step: 'date', student_id: student?.id, student_name: student?.name, lesson_type: lessonType, duration_mins: durationMins } } 
        };
      }
      const allTimes = extractMultipleTimes(input, baseDate);
      if (allTimes.length > 1 && isAvailability) {
        const bookingsToInsert = allTimes.map(startTime => ({
          user_id: userId,
          student_id: null,
          title: "Available Slot",
          lesson_type: "Availability",
          start_time: startTime.toISOString(),
          end_time: addMinutes(startTime, durationMins).toISOString(),
          status: "available"
        }));
        const { error } = await supabase.from("bookings").insert(bookingsToInsert);
        if (error) return { success: false, message: "Failed to create gaps: " + error.message };
        const timeList = allTimes.map(t => format(t, "p")).join(", ");
        return { 
          success: true, 
          message: `Success! I've added **${allTimes.length} lesson gaps** for **${format(baseDate, "do MMMM")}** at **${timeList}**.`, 
          actionTaken: "multiple_bookings" 
        };
      }
      const title = isAvailability ? "Available Slot" : (student ? `${student.name} - ${lessonType}` : lessonType);
      const { error } = await supabase.from("bookings").insert({ 
        user_id: userId, 
        student_id: isAvailability ? null : (student?.id || null), 
        title: title, 
        lesson_type: lessonType, 
        start_time: baseDate.toISOString(), 
        end_time: addMinutes(baseDate, durationMins).toISOString(), 
        status: status 
      });
      if (error) return { success: false, message: "Failed to create booking: " + error.message };
      return { 
        success: true, 
        message: `Added a ${durationMins >= 60 ? (durationMins/60) + ' hour' : durationMins + ' min'} ${isAvailability ? 'lesson gap' : lessonType.toLowerCase()} at ${format(baseDate, "p")} on ${format(baseDate, "MMM do")}.`, 
        actionTaken: "booking" 
      };
    }

    // --- OTHER PATTERNS (STUDENTS, EXPENSES, ETC) ---
    const isStudentKeyword = input.includes("student") || input.includes("learner") || input.includes("pupil");
    if (input.includes("add") && isStudentKeyword) {
      const nameMatch = text.match(/add (?:a )?new (?:student|learner|pupil) (?:called |named )?([a-z\s]+)/i);
      const name = nameMatch ? nameMatch[1].trim() : null;
      return { success: true, message: name ? `Sure! I'll help you add **${name}**. What is their date of birth?` : "Sure! I can help you add a new student. What is the student's name?", newContext: { pendingStudent: { step: name ? 'dob' : 'name', name: name } } };
    }

    const expenseMatch = input.match(/add (?:£|\$)?(\d+(?:\.\d+)?) (\w+) expense(?: (.+))?/i);
    if (expenseMatch) {
      const [_, amount, category, description] = expenseMatch;
      const { error } = await supabase.from("expenditures").insert({ user_id: userId, amount: parseFloat(amount), category: category.charAt(0).toUpperCase() + category.slice(1), description: description || `AI Added: ${category}`, date: format(new Date(), "yyyy-MM-dd") });
      if (error) return { success: false, message: "Failed to add expense: " + error.message };
      return { success: true, message: `Added £${amount} expense for ${category}.`, actionTaken: "expense" };
    }

    const mileageValueMatch = input.match(/(\d+(?:\.\d+)?)/); 
    const hasMileageKeyword = input.includes("mileage") || input.includes("miles") || input.includes("odo");
    if (mileageValueMatch && hasMileageKeyword) {
      const value = parseFloat(mileageValueMatch[1]);
      if (cars.length === 0) return { success: false, message: "You haven't added any cars to your mileage tracker yet." };
      let targetCar = cars[0]; 
      const matchedCar = cars.find(c => input.includes(c.make.toLowerCase()) || input.includes(c.model.toLowerCase()));
      if (matchedCar) targetCar = matchedCar;
      const isAdditive = input.includes("add") || input.includes("plus") || input.includes("driven") || input.includes("did") || (value < 1000 && !input.includes("set") && !input.includes("is"));
      let finalMileage = value;
      if (isAdditive) {
        const { data: latestEntry } = await supabase.from("car_mileage_entries").select("current_mileage").eq("car_id", targetCar.id).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
        finalMileage = (latestEntry?.current_mileage || targetCar.initial_mileage) + value;
      }
      const { error = null } = await supabase.from("car_mileage_entries").insert({ user_id: userId, car_id: targetCar.id, current_mileage: finalMileage, entry_date: format(new Date(), "yyyy-MM-dd"), notes: isAdditive ? `Added ${value} miles via AI` : "Updated total via AI" });
      if (error) return { success: false, message: "Failed to record mileage: " + error.message };
      return { success: true, message: isAdditive ? `Added ${value} miles to your ${targetCar.make}. New total is ${finalMileage.toFixed(0)}.` : `Updated total mileage for your ${targetCar.make} to ${finalMileage.toFixed(0)}.`, actionTaken: "mileage" };
    }

    if (input.includes("next") && !isAvailabilityQueryInput(input) && (input.includes("lesson") || input.includes("booking") || input.includes("schedule") || input.includes("who"))) {
      const { data: nextBooking } = await supabase.from("bookings").select("id, title, start_time, lesson_type, students(name)").eq("user_id", userId).eq("status", "scheduled").gt("start_time", new Date().toISOString()).order("start_time", { ascending: true }).limit(1).maybeSingle();
      if (!nextBooking) return { success: true, message: "You don't have any more lessons scheduled for today or in the future." };
      const startTime = parseISO(nextBooking.start_time);
      const studentName = (nextBooking.students as any)?.name || "a student";
      const dateStr = isToday(startTime) ? "today" : isSameDay(startTime, startOfTomorrow()) ? "tomorrow" : `on ${format(startTime, "EEEE, MMM do")}`;
      return { success: true, message: `Your next lesson is with **${studentName}** at **${format(startTime, "p")}** ${dateStr}. It's a **${nextBooking.lesson_type}**.`, actionTaken: "query_next_lesson" };
    }

    // --- AVAILABILITY QUERIES ---
    const isAvailabilityQuery = isAvailabilityQueryInput(input);
    const isEarningsQuery = input.includes("earnings") || input.includes("income") || input.includes("revenue") || input.includes("made") || input.includes("profit");

    if (isAvailabilityQuery) {
      const now = new Date();
      const today = startOfDay(now);
      let searchStart = today;
      let searchEnd = addWeeks(now, 4);
      let rangeLabel = "in the next 4 weeks";
      let requestedWeekday: number | null = null;

      if (/\btoday\b|\btonight\b/.test(input)) {
        searchEnd = endOfDay(now);
        rangeLabel = "today";
      } else if (/\btomorrow\b/.test(input)) {
        searchStart = startOfTomorrow();
        searchEnd = endOfDay(searchStart);
        rangeLabel = "tomorrow";
      } else if (/\bnext week\b/.test(input)) {
        searchStart = addWeeks(startOfWeek(now, { weekStartsOn: 1 }), 1);
        searchEnd = endOfWeek(searchStart, { weekStartsOn: 1 });
        rangeLabel = "next week";
      } else if (/\bthis week\b/.test(input)) {
        searchEnd = endOfWeek(now, { weekStartsOn: 1 });
        rangeLabel = "this week";
      } else if (/\bweekend\b/.test(input)) {
        const saturday = now.getDay() === 6 ? today : now.getDay() === 0 ? subDays(today, 1) : startOfDay(nextDay(today, 6));
        searchStart = now.getDay() === 0 ? today : saturday;
        searchEnd = endOfDay(addDays(saturday, 1));
        rangeLabel = "this weekend";
      } else {
        const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
        const requestedDay = weekdays.findIndex(day => input.includes(day));
        if (requestedDay !== -1) {
          requestedWeekday = requestedDay;
          if (/\bnext\b/.test(input)) {
            searchStart = today;
            searchEnd = endOfDay(addWeeks(today, 4));
            rangeLabel = `on ${weekdays[requestedDay]}s over the next 4 weeks`;
          } else {
            const dayOffset = (requestedDay - now.getDay() + 7) % 7;
            const dayDate = addDays(today, dayOffset);
            searchStart = dayDate;
            searchEnd = endOfDay(dayDate);
            rangeLabel = `on ${format(dayDate, "EEEE")}`;
          }
        } else {
          const hasSpecificDate = /\b\d{1,2}(?:st|nd|rd|th)?(?:\/|\s+)(?:\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b/i.test(input);
          if (hasSpecificDate) {
            const parsedRequest = parseDateTime(input);
            searchStart = startOfDay(parsedRequest.date);
            searchEnd = endOfDay(parsedRequest.date);
            rangeLabel = isToday(parsedRequest.date) ? "today" : `on ${format(parsedRequest.date, "EEEE, MMM do")}`;
          }
        }
      }

      const [bookingsResult, profileResult] = await Promise.all([
        supabase
          .from("bookings")
          .select("id, start_time, end_time, status")
          .eq("user_id", userId)
          .neq("status", "cancelled")
          .lt("start_time", searchEnd.toISOString())
          .gt("end_time", searchStart.toISOString())
          .order("start_time", { ascending: true }),
        supabase.from("profiles").select("*").eq("id", userId).single()
      ]);

      if (bookingsResult.error) {
        return { success: false, message: `I couldn't check your diary: ${bookingsResult.error.message}` };
      }
      if (profileResult.error) {
        return { success: false, message: `I couldn't load your working hours: ${profileResult.error.message}` };
      }

      const requestedDuration = getRequestedDuration(input);
      const lessonDuration = requestedDuration || 60;
      const profile = profileResult.data;
      const workingHours = profile?.working_hours || {};
      const intervalMinutes = Math.max(15, profile?.booking_interval_mins || 30);
      const bufferMinutes = Math.max(0, profile?.booking_buffer_mins || 0);
      const fallbackStartHour = profile?.calendar_start_hour ?? 9;
      const fallbackEndHour = profile?.calendar_end_hour ?? 18;
      const allBookings = bookingsResult.data || [];

      type TimeWindow = { start: number; end: number };
      const availabilityWindows: TimeWindow[] = [];
      const busyWindows: TimeWindow[] = allBookings
        .filter(booking => booking.status !== "available")
        .map(booking => ({
          start: parseISO(booking.start_time).getTime() - bufferMinutes * 60000,
          end: parseISO(booking.end_time).getTime() + bufferMinutes * 60000
        }));

      for (let day = startOfDay(searchStart); day <= searchEnd; day = addDays(day, 1)) {
        if (requestedWeekday !== null && day.getDay() !== requestedWeekday) continue;

        const dayNumber = day.getDay().toString();
        const configuredHours = workingHours[dayNumber];
        const dayHours = configuredHours || {
          active: day.getDay() >= 1 && day.getDay() <= 5,
          start: `${String(fallbackStartHour).padStart(2, "0")}:00`,
          end: `${String(fallbackEndHour).padStart(2, "0")}:00`
        };

        if (!dayHours.active) continue;

        const parseWorkingTime = (value: string | number | undefined, fallbackHour: number) => {
          if (typeof value === "number") return [value, 0];
          const [hours, minutes] = (value || `${fallbackHour}:00`).split(":").map(Number);
          return [hours, minutes || 0];
        };
        const [startHour, startMinute] = parseWorkingTime(dayHours.start, fallbackStartHour);
        const [endHour, endMinute] = parseWorkingTime(dayHours.end, fallbackEndHour);
        availabilityWindows.push({
          start: setMinutes(setHours(startOfDay(day), startHour), startMinute).getTime(),
          end: setMinutes(setHours(startOfDay(day), endHour), endMinute).getTime()
        });
      }

      allBookings
        .filter(booking => {
          if (booking.status !== "available") return false;
          return requestedWeekday === null || parseISO(booking.start_time).getDay() === requestedWeekday;
        })
        .forEach(booking => availabilityWindows.push({
          start: parseISO(booking.start_time).getTime(),
          end: parseISO(booking.end_time).getTime()
        }));

      const mergedAvailability = availabilityWindows
        .filter(window => window.end > window.start)
        .sort((a, b) => a.start - b.start)
        .reduce<TimeWindow[]>((merged, window) => {
          const previous = merged[merged.length - 1];
          if (previous && window.start <= previous.end) {
            previous.end = Math.max(previous.end, window.end);
          } else {
            merged.push({ ...window });
          }
          return merged;
        }, []);

      const durationMs = lessonDuration * 60000;
      const intervalMs = intervalMinutes * 60000;
      const earliestStart = Math.max(Date.now(), searchStart.getTime());
      const calculatedSlots: Array<{ start_time: string; end_time: string; computedDuration: number }> = [];

      for (const window of mergedAvailability) {
        const windowStart = Math.max(window.start, earliestStart);
        let candidateStart = Math.ceil(windowStart / intervalMs) * intervalMs;
        const usableEnd = Math.min(window.end, searchEnd.getTime());

        while (candidateStart + durationMs <= usableEnd && calculatedSlots.length < 40) {
          const candidateEnd = candidateStart + durationMs;
          const clashes = busyWindows.some(busy => candidateStart < busy.end && candidateEnd > busy.start);
          if (!clashes) {
            calculatedSlots.push({
              start_time: new Date(candidateStart).toISOString(),
              end_time: new Date(candidateEnd).toISOString(),
              computedDuration: lessonDuration
            });
          }
          candidateStart += intervalMs;
        }
        if (calculatedSlots.length >= 40) break;
      }

      const hasRequestedClockTime = /\bat\s+\d{1,2}(?::|\.)?\d{0,2}\s*(?:am|pm)?\b|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/i.test(input);
      const requestedDateTime = parseDateTime(input);
      const requestedTime = hasRequestedClockTime
        ? { hours: requestedDateTime.date.getHours(), minutes: requestedDateTime.date.getMinutes() }
        : null;

      const matchingSlots = calculatedSlots
        .filter(slot => {
          if (!requestedTime) return true;
          const start = parseISO(slot.start_time);
          return start.getHours() === requestedTime.hours && start.getMinutes() === requestedTime.minutes;
        })
        .slice(0, 20);

      const durationLabel = ` ${formatDuration(lessonDuration)}`;
      if (matchingSlots.length === 0) {
        return {
          success: true,
          message: `You don't have any${durationLabel} free lesson spaces ${rangeLabel}${requestedTime ? ` at ${format(requestedDateTime.date, "p")}` : ""}.`,
          actionTaken: "query_availability"
        };
      }

      const onlyNext = /\b(next|earliest|soonest|nearest)\b/.test(input);
      if (onlyNext) {
        const nextSlot = matchingSlots[0];
        return {
          success: true,
          message: `Your next${durationLabel} free lesson space is **${format(parseISO(nextSlot.start_time), "EEEE, MMM do 'at' p")}**.`,
          actionTaken: "query_availability"
        };
      }

      let message = `Here are your${durationLabel} free lesson spaces ${rangeLabel}:\n\n`;
      matchingSlots.forEach(slot => {
        message += `  • ${format(parseISO(slot.start_time), "EEE, MMM do")} at ${format(parseISO(slot.start_time), "p")}\n`;
      });

      return { success: true, message: message.trim(), actionTaken: "query_availability" };
    }

    // --- EARNINGS QUERIES ---
    if (isEarningsQuery) {
      const now = new Date();
      const weekStart = startOfWeek(now, { weekStartsOn: 1 });
      const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
      const monthStart = startOfMonth(now);
      const monthEnd = endOfMonth(now);

      // Fetch instructor settings for rate
      const { data: profile } = await supabase
        .from("profiles")
        .select("hourly_rate, rate_1h, rate_1_5h, rate_2h, custom_hourly_rate_1, custom_hourly_rate_2, custom_hourly_rate_3")
        .eq("id", userId)
        .single();

      const rate = profile?.hourly_rate || 0;

      // Calculate weekly earnings
      const { data: weeklyBookings } = await supabase
        .from("bookings")
        .select("start_time, end_time, students(pricing_option)")
        .eq("user_id", userId)
        .eq("status", "completed")
        .gte("start_time", weekStart.toISOString())
        .lte("end_time", weekEnd.toISOString());

      let weeklyEarnings = 0;
      weeklyBookings?.forEach(b => {
        const duration = differenceInMinutes(new Date(b.end_time), new Date(b.start_time)) / 60;
        weeklyEarnings += calculateLessonPrice(duration, profile, b.students?.pricing_option as StudentPricingOption | undefined);
      });

      // Calculate monthly earnings
      const { data: monthlyBookings } = await supabase
        .from("bookings")
        .select("start_time, end_time, students(pricing_option)")
        .eq("user_id", userId)
        .eq("status", "completed")
        .gte("start_time", monthStart.toISOString())
        .lte("end_time", monthEnd.toISOString());

      let monthlyEarnings = 0;
      monthlyBookings?.forEach(b => {
        const duration = differenceInMinutes(new Date(b.end_time), new Date(b.start_time)) / 60;
        monthlyEarnings += calculateLessonPrice(duration, profile, b.students?.pricing_option as StudentPricingOption | undefined);
      });

      let message = `**Earnings Summary**\n\n`;
      message += `This week: **£${weeklyEarnings.toFixed(2)}**\n`;
      message += `This month: **£${monthlyEarnings.toFixed(2)}**\n\n`;
      message += `Based on your rate of **£${rate}/hour** and ${weeklyBookings?.length || 0} completed lessons this week.`;

      return { success: true, message, actionTaken: "query_earnings" };
    }
    
        return {
          success: false,
          message: "I'm not sure how to do that yet. Try: 'Remind me to call John', 'Add £20 fuel expense', or 'Add a 2 hour gap tomorrow at 2pm'."
        };
  } catch (err: any) {
    console.error("AI Logic Error:", err);
    return { success: false, message: "Internal logic error: " + err.message };
  }
};