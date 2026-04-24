import { 
  TimeUnit, 
  BudgetResourceAssignment, 
  BudgetScenario, 
  ResourceRates, 
  Resource 
} from '../types/budget';

/**
 * Convert time amount to hours based on the time unit
 * @param amount - The time amount
 * @param unit - The time unit (hours, days, or weeks)
 * @returns The equivalent hours
 */
export function convertToHours(amount: number, unit: TimeUnit): number {
  switch (unit) {
    case 'hours':
      return amount;
    case 'days':
      return amount * 8;
    case 'weeks':
      return amount * 40;
    default:
      return amount; // Fallback, though TypeScript should prevent this
  }
}

/**
 * Calculate billable hours considering FTE
 * @param amount - The time amount
 * @param unit - The time unit (hours, days, or weeks)
 * @param fte - The FTE fraction (e.g., 0.5 for half-time)
 * @returns The billable hours
 */
export function calculateBillableHours(amount: number, unit: TimeUnit, fte: number): number {
  const hours = convertToHours(amount, unit);
  return hours * fte;
}

/**
 * Calculate line item cost
 * @param hours - The billable hours
 * @param hourlyRate - The hourly rate for the resource
 * @returns The cost for this line item
 */
export function calculateLineItemCost(hours: number, hourlyRate: number): number {
  return hours * hourlyRate;
}

/**
 * Calculate scenario subtotal from assignments
 * @param assignments - Array of resource assignments
 * @param selectedProjectTypeId - The selected project type ID (not used in calculation but kept for API consistency)
 * @param resourceRates - Map of resource IDs to their hourly rates
 * @returns The subtotal for the scenario
 */
export function calculateScenarioSubtotal(
  assignments: BudgetResourceAssignment[],
  selectedProjectTypeId: string,
  resourceRates: ResourceRates
): number {
  let subtotal = 0;
  
  assignments.forEach(assignment => {
    // Get the hourly rate for this resource, default to 0 if not found
    const hourlyRate = resourceRates[assignment.resourceId] || 0;
    
    const billableHours = calculateBillableHours(
      assignment.timeAmount,
      assignment.timeUnit,
      assignment.fte
    );
    
    const lineItemCost = calculateLineItemCost(billableHours, hourlyRate);
    subtotal += lineItemCost;
  });
  
  return subtotal;
}

/**
 * Calculate warranty amount from subtotal and warranty percentage
 * @param subtotal - The subtotal amount
 * @param warrantyPercentage - The warranty percentage (e.g., 25 for 25%)
 * @returns The warranty amount
 */
export function calculateWarrantyAmount(subtotal: number, warrantyPercentage: number): number {
  return subtotal * (warrantyPercentage / 100);
}

/**
 * Calculate scenario total from subtotal and warranty amount
 * @param subtotal - The subtotal amount
 * @param warrantyAmount - The warranty amount
 * @returns The total amount for the scenario
 */
export function calculateScenarioTotal(subtotal: number, warrantyAmount: number): number {
  return subtotal + warrantyAmount;
}

/**
 * Calculate scenario summary including subtotal, warranty amount, and total
 * @param scenario - The budget scenario
 * @param selectedProjectTypeId - The selected project type ID
 * @param resourceRates - Map of resource IDs to their hourly rates
 * @returns An object containing subtotal, warrantyAmount, and total
 */
export function calculateScenarioSummary(
  scenario: BudgetScenario,
  selectedProjectTypeId: string,
  resourceRates: ResourceRates
) {
  const subtotal = calculateScenarioSubtotal(
    scenario.assignments,
    selectedProjectTypeId,
    resourceRates
  );
  
  const warrantyAmount = calculateWarrantyAmount(subtotal, scenario.warrantyPercentage);
  const total = calculateScenarioTotal(subtotal, warrantyAmount);
  
  return {
    subtotal,
    warrantyAmount,
    total
  };
}