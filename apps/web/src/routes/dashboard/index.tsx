import CalendarView from "@/components/calendar/calendar-view";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/")({
	component: CalendarView
});
