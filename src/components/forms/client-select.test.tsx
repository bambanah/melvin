import { Form, FormField } from "@/components/ui/form";
import { render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => ({
	trpc: {
		clients: {
			list: {
				useQuery: ({ includeInactive }: { includeInactive?: boolean }) => ({
					data: {
						clients: [
							{ id: "c1", name: "Ann", active: true },
							...(includeInactive
								? [{ id: "c2", name: "Bob", active: false }]
								: [])
						]
					}
				})
			}
		}
	}
}));

import ClientSelect from "./client-select";

function Harness({ clientId }: { clientId: string }) {
	const form = useForm({ defaultValues: { clientId } });
	return (
		<Form {...form}>
			<FormField
				name="clientId"
				control={form.control}
				render={({ field }) => (
					<ClientSelect onValueChange={field.onChange} value={field.value} />
				)}
			/>
		</Form>
	);
}

describe("ClientSelect", () => {
	it("shows an inactive Client when they are the selected value", () => {
		render(<Harness clientId="c2" />);

		expect(screen.getByRole("combobox").textContent).toBe("Bob");
	});
});
