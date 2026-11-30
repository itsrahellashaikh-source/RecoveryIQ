import type { Agent } from '../types';

const demoAgentNames: Readonly<Record<string, string>> = {
  'AGENT-001': 'Aarav Sharma',
  'AGENT-002': 'Priya Patel',
  'AGENT-003': 'Rohan Deshmukh',
  'AGENT-004': 'Ananya Iyer',
  'AGENT-005': 'Vikram Singh',
  'AGENT-006': 'Meera Nair',
  'AGENT-007': 'Arjun Rao',
  'AGENT-008': 'Kavya Joshi',
  'AGENT-009': 'Aditya Kulkarni',
  'AGENT-010': 'Neha Mehta',
  'AGENT-011': 'Rahul Verma',
  'AGENT-012': 'Ishita Banerjee',
  'AGENT-013': 'Sanjay Kapoor',
  'AGENT-014': 'Pooja Reddy',
  'AGENT-015': 'Karan Malhotra',
};

export function withDemoAgentNames(agents: Agent[]): Agent[] {
  return agents.map(agent => {
    if (agent.name?.trim()) return agent;
    const name = demoAgentNames[agent.agent_id];
    return name ? { ...agent, name } : agent;
  });
}
