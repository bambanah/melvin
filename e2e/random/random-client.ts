import { faker } from "@faker-js/faker";

export const randomClient = ({
	name,
	number,
	billTo
}: {
	name?: string;
	number?: number;
	billTo?: string;
} = {}) => {
	const clientName = name ?? faker.person.fullName();

	return {
		name: clientName,
		number: number?.toString() ?? `43${faker.string.numeric(7)}`,
		invoiceNumberPrefix: `${clientName.split(" ").slice(-1)}-`,
		billTo: billTo ?? faker.company.name()
	};
};
