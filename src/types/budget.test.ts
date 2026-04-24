import { 
  TimeUnit, 
  ScenarioName, 
  ProjectType, 
  FteOption, 
  Resource, 
  ResourceRates, 
  BudgetResourceAssignment, 
  BudgetScenario, 
  BudgetState, 
  AppConfig 
} from './budget';

// Test that all types can be instantiated correctly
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

const testBudgetState: BudgetState = {
  projectType: 'Web Application',
  scenarios: [testScenario],
  resourceRates: testResourceRates
};

const testAppConfig: AppConfig = {
  defaultWarrantyPercentage: 25
};

// Simple validation tests
console.log('Testing Budget Types...');
console.log('✓ Resource type works:', testResource.name);
console.log('✓ ResourceRates type works:', testResourceRates['res-1']);
console.log('✓ BudgetResourceAssignment type works:', testAssignment.timeAmount, testAssignment.timeUnit);
console.log('✓ BudgetScenario type works:', testScenario.name, testScenario.warrantyPercentage);
console.log('✓ BudgetState type works:', testBudgetState.projectType, testBudgetState.scenarios.length);
console.log('✓ AppConfig type works:', testAppConfig.defaultWarrantyPercentage);
console.log('All type tests passed!');