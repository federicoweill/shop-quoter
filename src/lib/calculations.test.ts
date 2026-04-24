import { 
  convertToHours,
  calculateBillableHours,
  calculateLineItemCost,
  calculateScenarioSubtotal,
  calculateWarrantyAmount,
  calculateScenarioTotal,
  calculateScenarioSummary
} from './calculations';
import { 
  TimeUnit,
  BudgetResourceAssignment,
  BudgetScenario,
  ResourceRates,
  Resource
} from '../types/budget';

// Mock data for testing
const testResource: Resource = {
  id: 'res-1',
  name: 'Developer'
};

const testResourceRates: ResourceRates = {
  'res-1': 75.50
};

const testAssignment: BudgetResourceAssignment = {
  resourceId: 'res-1',
  timeAmount: 10,
  timeUnit: 'hours',
  fte: 1
};

const testScenario: BudgetScenario = {
  name: 'Recommended',
  warrantyPercentage: 25,
  assignments: [testAssignment]
};

console.log('Testing Calculation Functions...');

// Test convertToHours
console.log('convertToHours(8, "hours"):', convertToHours(8, 'hours')); // 8
console.log('convertToHours(1, "days"):', convertToHours(1, 'days')); // 8
console.log('convertToHours(1, "weeks"):', convertToHours(1, 'weeks')); // 40

// Test calculateBillableHours
console.log('calculateBillableHours(8, "hours", 1):', calculateBillableHours(8, 'hours', 1)); // 8
console.log('calculateBillableHours(8, "hours", 0.5):', calculateBillableHours(8, 'hours', 0.5)); // 4
console.log('calculateBillableHours(1, "days", 1):', calculateBillableHours(1, 'days', 1)); // 8
console.log('calculateBillableHours(1, "weeks", 0.5):', calculateBillableHours(1, 'weeks', 0.5)); // 20

// Test calculateLineItemCost
console.log('calculateLineItemCost(10, 75.5):', calculateLineItemCost(10, 75.5)); // 755

// Test calculateScenarioSubtotal
console.log('calculateScenarioSubtotal([testAssignment], "project-1", testResourceRates):', 
  calculateScenarioSubtotal([testAssignment], 'project-1', testResourceRates)); // 755

// Test calculateWarrantyAmount
console.log('calculateWarrantyAmount(1000, 25):', calculateWarrantyAmount(1000, 25)); // 250

// Test calculateScenarioTotal
console.log('calculateScenarioTotal(1000, 250):', calculateScenarioTotal(1000, 250)); // 1250

// Test calculateScenarioSummary
const summary = calculateScenarioSummary(testScenario, 'project-1', testResourceRates);
console.log('calculateScenarioSummary:', summary);
// Expected: subtotal=755, warrantyAmount=188.75, total=943.75

console.log('All calculation tests completed!');