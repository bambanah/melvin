import AuthTextField from "@/components/auth/auth-text-field";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { authClient } from "@/lib/auth-client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { toast } from "react-toastify";
import { z } from "zod";

const loginFormSchema = z.object({
	email: z.email(),
	password: z.string().min(1, "Password is required")
});
type LoginFormSchema = z.infer<typeof loginFormSchema>;

interface Props {
	callbackUrl: string;
}

const LoginForm = ({ callbackUrl }: Props) => {
	const form = useForm<LoginFormSchema>({
		resolver: zodResolver(loginFormSchema),
		defaultValues: { email: "", password: "" }
	});

	const onSubmit = async (data: LoginFormSchema) => {
		const { error } = await authClient.signIn.email({
			email: data.email,
			password: data.password,
			callbackURL: callbackUrl
		});

		if (error) {
			toast.error(error.message ?? "Couldn't sign in");
		}
	};

	return (
		<Form {...form}>
			<form
				onSubmit={form.handleSubmit(onSubmit)}
				className="flex w-full flex-col gap-4"
			>
				<AuthTextField
					control={form.control}
					name="email"
					placeholder="Email Address"
				/>
				<AuthTextField
					control={form.control}
					name="password"
					type="password"
					placeholder="Password"
				/>
				<Button
					type="submit"
					className="w-full"
					disabled={form.formState.isSubmitting}
				>
					Sign in
				</Button>
				<Link
					to="/forgot-password"
					className="text-muted-foreground self-center text-sm underline"
				>
					Forgot your password?
				</Link>
			</form>
		</Form>
	);
};

export default LoginForm;
