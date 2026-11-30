import { sentimentDataset } from '../data/sentimentDataset';
import { api } from './api';
import { createJsonFile, type DownloadFile } from '../utils/fileExport';
import { withDemoAgentNames } from '../utils/demoAgentRoster';

function routeFor(pathname: string): string {
  if (pathname.startsWith('/cases/')) return '/cases/:caseId';
  return pathname;
}

export async function createPageExport(pathname: string): Promise<DownloadFile> {
  const route = routeFor(pathname);
  let data: unknown;
  let name: string;
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  switch (route) {
    case '/dashboard':
      data = await Promise.all([api.getKPIData(), api.getCases()])
        .then(([metrics, cases]) => ({ metrics, cases }));
      name = 'Executive_Overview';
      break;
    case '/cases/:caseId':
      data = await api.getCaseDetail(decodeURIComponent(pathname.split('/').pop() || ''));
      name = 'Recovery_Case';
      break;
    case '/cases':
    case '/risk-analysis':
      data = await api.getCases();
      name = route === '/cases' ? 'Recovery_Cases' : 'Risk_Analysis_Cases';
      break;
    case '/agents':
      data = withDemoAgentNames(await api.getAgents());
      name = 'Agent_Operations';
      break;
    case '/allocation':
      data = await Promise.all([api.getAgents(), api.getCases()])
        .then(([agents, cases]) => ({ agents: withDemoAgentNames(agents), cases }));
      name = 'Case_Allocation';
      break;
    case '/agent/worklist':
      data = await Promise.all([api.getCases(), api.getFieldTasks(), api.getFieldVisits()])
        .then(([cases, tasks, visits]) => ({ cases, tasks, visits }));
      name = 'Field_Worklist';
      break;
    case '/territory':
      data = await api.getTerritory('city');
      name = 'Territory_Recovery';
      break;
    case '/digital-campaigns':
      data = await api.getCampaigns();
      name = 'Digital_Campaigns';
      break;
    case '/payments':
      data = await api.getPayments();
      name = 'Payment_Records';
      break;
    case '/promises':
      data = await api.getPromises();
      name = 'Promise_to_Pay_Records';
      break;
    case '/sentiment':
      data = sentimentDataset;
      name = 'Generic_Sentiment_Records';
      break;
    case '/borrower-notes':
      data = await api.getBorrowerNotes();
      name = 'Borrower_Notes';
      break;
    case '/analytics':
      data = {
        cases: await api.getCases(),
        note: 'For the selected Analytics date range, use the page-specific Export control.',
      };
      name = 'Analytics_Case_Data';
      break;
    case '/reports': {
      const csv = await api.exportReport('recovery').then(blob => blob.text());
      name = 'Recovery_Report_CSV';
      return {
        blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
        filename: `RecoverIQ_${name}_${timestamp}.csv`,
      };
    }
    case '/audit-logs':
      data = await api.getAuditLogs({ page: 1, page_size: 100 });
      name = 'Audit_Logs';
      break;
    case '/settings':
      data = await api.getSettings();
      name = 'Settings';
      break;
    default:
      throw new Error('Export is not available for this page.');
  }

  return createJsonFile(
    { generated_at: new Date().toISOString(), source: pathname, data },
    `RecoverIQ_${name}_${timestamp}.json`,
  );
}
