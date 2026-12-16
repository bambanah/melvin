import { useEffect } from "react";

const DEFAULT_TITLE = "Melvin";

export function DocumentTitle({ title }: { title: string }) {
	useEffect(() => {
		document.title = title;
		return () => {
			document.title = DEFAULT_TITLE;
		};
	}, [title]);

	return null;
}
