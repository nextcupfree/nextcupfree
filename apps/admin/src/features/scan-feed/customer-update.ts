// New counter value of a Customer → updated Customer (balances are per Program and counter).
import type { Customer } from "../../shared/types.ts";

export function withBalance(customer: Customer, programId: string, counter: string, balance: number): Customer {
  const program = customer.balances[programId] ?? {};
  return { ...customer, balances: { ...customer.balances, [programId]: { ...program, [counter]: balance } } };
}
