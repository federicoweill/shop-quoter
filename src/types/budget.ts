export type TimeUnit = 'hours' | 'days' | 'weeks';

export type ScenarioName = 'Recommended' | 'Min' | 'Max';

export type ProjectType = string;

export type FteOption = number;

export interface Resource {
  id: string;
  name: string;
}

export interface ResourceRates {
  [resourceId: string]: number; // hourly rate
}

export interface BudgetResourceAssignment {
  resourceId: string;
  timeAmount: number;
  timeUnit: TimeUnit;
  fte: FteOption;
}

export interface BudgetScenario {
  name: ScenarioName;
  warrantyPercentage: number;
  assignments: BudgetResourceAssignment[];
}

export interface BudgetState {
  projectType: ProjectType;
  scenarios: BudgetScenario[];
  resourceRates: ResourceRates;
}

export interface AppConfig {
  defaultWarrantyPercentage: number;
}