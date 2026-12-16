export interface TimeSpan {
	startTime?: Date | null;
	endTime?: Date | null;
}

export interface ConflictingActivity {
	id: string;
	startTime: Date | null;
	endTime: Date | null;
	client: {
		name: string;
	} | null;
}

export function spansOverlap(a: TimeSpan, b: TimeSpan): boolean {
	if (!a.startTime || !a.endTime || !b.startTime || !b.endTime) return false;
	return a.startTime < b.endTime && a.endTime > b.startTime;
}

export function findOverlap<
	T extends ConflictingActivity & { isGroup: boolean | null }
>(span: TimeSpan, sameDay: T[]): T | null {
	return (
		sameDay.find(
			(other) => other.isGroup === false && spansOverlap(span, other)
		) ?? null
	);
}

export function formatOverlapError(conflicting: ConflictingActivity): string {
	const clientName = conflicting.client?.name ?? "Unknown Client";
	const start = conflicting.startTime ? formatTime(conflicting.startTime) : "?";
	const end = conflicting.endTime ? formatTime(conflicting.endTime) : "?";

	return `This time overlaps with an activity for ${clientName} (${start} - ${end})`;
}

function formatTime(date: Date): string {
	const hours = date.getUTCHours().toString().padStart(2, "0");
	const minutes = date.getUTCMinutes().toString().padStart(2, "0");
	return `${hours}:${minutes}`;
}
