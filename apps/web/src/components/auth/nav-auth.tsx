import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { ExternalLink, File, LogOut, Settings, User } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";

const NavAuth = () => {
	const { data: session } = authClient.useSession();
	const navigate = useNavigate();

	const user = session?.user;

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="ghost" size="icon">
					<User />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent className="w-56">
				{user?.email && <DropdownMenuLabel>{user.email}</DropdownMenuLabel>}
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<Link to="/dashboard/account">
						<DropdownMenuItem className="cursor-pointer">
							<Settings className="mr-2 h-4 w-4" />
							<span>Settings</span>
						</DropdownMenuItem>
					</Link>
					<a href="/price-guide-24-25.pdf" target="_blank">
						<DropdownMenuItem className="cursor-pointer">
							<File className="mr-2 h-4 w-4" />
							<span>Price Guide</span>
							<ExternalLink className="ml-2 h-4 w-4" />
						</DropdownMenuItem>
					</a>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					className="cursor-pointer"
					onClick={async () => {
						await authClient.signOut();
						navigate({ to: "/" });
					}}
				>
					<LogOut className="mr-2 h-4 w-4" />
					<span>Log out</span>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export default NavAuth;
