import type {
  ComplaintCategory,
  ComplaintStatus,
  Department,
  McpToolDefinition,
  PriorityLevel,
} from './types.ts';

export const DEFAULT_N8N_MCP_URL =
  'https://ghkd.app.n8n.cloud/mcp/bdc6073a-ac33-4a11-9170-d6c8eedbdb49';

export const CSV_HEADERS = [
  'Complaint ID',
  'Customer Name',
  'Customer Email',
  'Order Number',
  'Seller Name',
  'Product Name',
  'Complaint Description',
  'Category',
  'Department',
  'Priority',
  'Status',
  'Date Submitted',
  'Last Updated',
  'Staff Notes',
  'Resolution Summary',
] as const;

export const COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'Delivery',
  'Product Quality',
  'Billing & Payment',
  'Refund & Returns',
  'Seller Issue',
  'Order Cancellation',
  'Customer Service',
  'Technical / Account Issue',
  'Other',
];

export const DEPARTMENTS: Department[] = [
  'Delivery Department',
  'Quality Assurance Department',
  'Billing Department',
  'Refunds Department',
  'Seller Support Department',
  'Customer Service Department',
  'IT Support Department',
];

export const PRIORITY_LEVELS: PriorityLevel[] = ['Low', 'Medium', 'High', 'Critical'];

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  'Pending',
  'Assigned',
  'In Progress',
  'Awaiting Customer',
  'Escalated',
  'Resolved',
  'Closed',
  'Rejected',
];

export const CATEGORY_TO_DEPARTMENT: Record<ComplaintCategory, Department> = {
  Delivery: 'Delivery Department',
  'Product Quality': 'Quality Assurance Department',
  'Billing & Payment': 'Billing Department',
  'Refund & Returns': 'Refunds Department',
  'Seller Issue': 'Seller Support Department',
  'Order Cancellation': 'Customer Service Department',
  'Customer Service': 'Customer Service Department',
  'Technical / Account Issue': 'IT Support Department',
  Other: 'Customer Service Department',
};

export const PRIORITY_SLA: Record<
  PriorityLevel,
  { firstResponse: string; resolutionTarget: string; criteria: string }
> = {
  Low: {
    firstResponse: '3 working days',
    resolutionTarget: '7 working days',
    criteria: 'Minor inconvenience, packaging feedback, no money lost',
  },
  Medium: {
    firstResponse: '2 working days',
    resolutionTarget: '5 working days',
    criteria: 'Damaged product, wrong item, late delivery, fake listing',
  },
  High: {
    firstResponse: '1 working day',
    resolutionTarget: '3 working days',
    criteria: 'Double charge, delayed refund, marked delivered not received',
  },
  Critical: {
    firstResponse: '4 working hours',
    resolutionTarget: '24 hours',
    criteria: 'Safety hazard, overheating/fire, fraud, unauthorized transaction',
  },
};

export const STATUS_DESCRIPTIONS: Record<ComplaintStatus, string> = {
  Pending: 'Received and saved, awaiting initial review',
  Assigned: 'Routed to the responsible department queue',
  'In Progress': 'Support staff are actively investigating',
  'Awaiting Customer': 'Additional information or photos requested from customer',
  Escalated: 'Moved to a Customer Service Manager for urgent handling',
  Resolved: 'A resolution has been provided to the customer',
  Closed: 'Completed with no further action required',
  Rejected: 'Not accepted; reason emailed to the customer',
};

export const TRACKING_STEPS: ComplaintStatus[] = [
  'Pending',
  'Assigned',
  'In Progress',
  'Resolved',
  'Closed',
];

export function inferCategoryAndPriority(text: string): {
  category: ComplaintCategory;
  department: Department;
  priority: PriorityLevel;
} {
  const lower = text.toLowerCase();

  let category: ComplaintCategory = 'Other';
  if (
    /charg(ed)?\s*twice|double\s*charg|wrong\s*amount|payment\s*deduct|voucher|easypaisa|jazzcash|card|unauthorized/.test(
      lower
    )
  ) {
    category = 'Billing & Payment';
  } else if (/refund|return\s*(request|pickup|rejected)|money\s*back/.test(lower)) {
    category = 'Refund & Returns';
  } else if (
    /fire|smoke|smoking|hot|spark|shock|fake|non-?original|defect|broken|not\s*working|missing\s*part|quality/.test(
      lower
    )
  ) {
    category = 'Product Quality';
  } else if (
    /late|delay|deliver|parcel|courier|dex|rider|missing\s*parcel|wrong\s*item|damaged\s*on\s*delivery|never\s*received|marked\s*delivered/.test(
      lower
    )
  ) {
    category = 'Delivery';
  } else if (/seller|store|vendor|merchant/.test(lower)) {
    category = 'Seller Issue';
  } else if (/cancel/.test(lower)) {
    category = 'Order Cancellation';
  } else if (/app|website|login|account\s*lock|password|bug|error|checkout/.test(lower)) {
    category = 'Technical / Account Issue';
  } else if (/rude|support|no\s*response|agent/.test(lower)) {
    category = 'Customer Service';
  }

  let priority: PriorityLevel = 'Medium';
  if (
    /fire|smoke|smoking|burn|explod|spark|shock|safety|hack|fraud|unauthorized|stolen\s*card/.test(
      lower
    )
  ) {
    priority = 'Critical';
  } else if (
    /double\s*charg|charged\s*twice|payment\s*deduct|refund.*week|no\s*refund|delayed\s*refund|rejected\s*wrongly|marked\s*delivered.*not\s*received|never\s*got\s*the\s*parcel|never\s*received|missing\s*parcel/.test(
      lower
    )
  ) {
    priority = 'High';
  } else if (/packaging|box\s*dented|feedback|suggestion|minor/.test(lower)) {
    priority = 'Low';
  }

  return {
    category,
    department: CATEGORY_TO_DEPARTMENT[category],
    priority,
  };
}

export const MCP_TOOL_CATALOG: McpToolDefinition[] = [
  {
    name: 'submit_complaint',
    label: 'Submit Complaint',
    nodeType: 'Google Sheets',
    operation: 'append: sheet',
    adminOnly: false,
    description:
      'Appends a new customer complaint row to Google Sheets and generates a unique CMP-XXXX Complaint ID.',
    parameters: [
      { name: 'customerName', type: 'string', required: true, description: 'Full name of the customer' },
      { name: 'customerEmail', type: 'string', required: true, description: 'Email address for updates' },
      { name: 'orderNumber', type: 'string', description: 'Daraz order number (recommended)' },
      { name: 'sellerName', type: 'string', description: 'Seller or store name' },
      { name: 'productName', type: 'string', description: 'Product name' },
      { name: 'complaintDescription', type: 'string', required: true, description: 'Detailed description of the issue' },
      { name: 'category', type: 'string', enumValues: COMPLAINT_CATEGORIES, description: 'Complaint category (auto-inferred if omitted)' },
      { name: 'priority', type: 'string', enumValues: PRIORITY_LEVELS, description: 'Priority level (auto-inferred if omitted)' },
    ],
    sampleArgs: {
      customerName: 'Ayesha Siddiqui',
      customerEmail: 'ayesha.s@example.com',
      orderNumber: 'DRZ-884210',
      sellerName: 'TechHub Mall',
      productName: 'Wireless Earbuds Pro',
      complaintDescription: 'The left earbud does not charge out of the box.',
      category: 'Product Quality',
      priority: 'Medium',
    },
  },
  {
    name: 'get_complaint',
    label: 'Get Complaint',
    nodeType: 'Google Sheets',
    operation: 'read: sheet',
    adminOnly: false,
    description: 'Retrieves full details, current status, priority, and updates for a Complaint ID.',
    parameters: [
      { name: 'complaintId', type: 'string', required: true, description: 'Unique Complaint ID (e.g. CMP-6070)' },
    ],
    sampleArgs: {
      complaintId: 'CMP-6070',
    },
  },
  {
    name: 'list_complaints',
    label: 'List Complaints',
    nodeType: 'Google Sheets',
    operation: 'read: sheet',
    adminOnly: true,
    description: 'Lists complaint rows with optional status, priority, or department filters.',
    parameters: [
      { name: 'status', type: 'string', enumValues: ['', ...COMPLAINT_STATUSES], description: 'Filter by status (optional)' },
      { name: 'priority', type: 'string', enumValues: ['', ...PRIORITY_LEVELS], description: 'Filter by priority (optional)' },
      { name: 'department', type: 'string', enumValues: ['', ...DEPARTMENTS], description: 'Filter by department (optional)' },
    ],
    sampleArgs: {
      status: 'In Progress',
    },
  },
  {
    name: 'update_complaint',
    label: 'Update Complaint Status',
    nodeType: 'Google Sheets',
    operation: 'appendOrUpdate: sheet',
    adminOnly: true,
    description: 'Updates status, priority, department, staff notes, or resolution summary (Admin only).',
    parameters: [
      { name: 'complaintId', type: 'string', required: true, description: 'Complaint ID to update' },
      { name: 'status', type: 'string', enumValues: COMPLAINT_STATUSES, description: 'New complaint status' },
      { name: 'priority', type: 'string', enumValues: PRIORITY_LEVELS, description: 'Updated priority level' },
      { name: 'department', type: 'string', enumValues: DEPARTMENTS, description: 'Assigned department' },
      { name: 'staffNotes', type: 'string', description: 'Internal or customer-facing progress notes' },
      { name: 'resolutionSummary', type: 'string', description: 'Final resolution summary when resolved/closed' },
    ],
    sampleArgs: {
      complaintId: 'CMP-6070',
      status: 'In Progress',
      staffNotes: 'Contacted seller Saif regarding medium size shoe exchange.',
    },
  },
  {
    name: 'assign_complaint',
    label: 'Assign Department',
    nodeType: 'Google Sheets',
    operation: 'appendOrUpdate: sheet',
    adminOnly: true,
    description: 'Routes or reassigns a complaint to a specific Daraz department and marks status Assigned.',
    parameters: [
      { name: 'complaintId', type: 'string', required: true, description: 'Complaint ID to assign' },
      { name: 'department', type: 'string', required: true, enumValues: DEPARTMENTS, description: 'Target department' },
      { name: 'staffNotes', type: 'string', description: 'Routing reason or handoff note' },
    ],
    sampleArgs: {
      complaintId: 'CMP-6070',
      department: 'Delivery Department',
      staffNotes: 'Assigned for wrong shoe size delivery exchange.',
    },
  },
  {
    name: 'escalate_complaint',
    label: 'Escalate Complaint',
    nodeType: 'Google Sheets',
    operation: 'appendOrUpdate: sheet',
    adminOnly: true,
    description: 'Escalates a complaint to Customer Service Manager, sets status Escalated, and raises priority if needed.',
    parameters: [
      { name: 'complaintId', type: 'string', required: true, description: 'Complaint ID to escalate' },
      { name: 'reason', type: 'string', required: true, description: 'Escalation reason (SLA missed, disputed, critical safety)' },
      { name: 'priority', type: 'string', enumValues: ['High', 'Critical'], description: 'Target escalated priority' },
    ],
    sampleArgs: {
      complaintId: 'CMP-6070',
      reason: 'Customer awaiting medium size shoe replacement past target response time.',
      priority: 'High',
    },
  },
  {
    name: 'send_notification',
    label: 'Send Customer Email',
    nodeType: 'Gmail',
    operation: 'send: message',
    adminOnly: true,
    description: 'Sends a confirmation, status update, info request, or resolution email via n8n Gmail node.',
    parameters: [
      { name: 'complaintId', type: 'string', required: true, description: 'Complaint ID reference' },
      { name: 'to', type: 'string', required: true, description: 'Customer recipient email address' },
      { name: 'subject', type: 'string', required: true, description: 'Email subject line' },
      { name: 'message', type: 'string', required: true, description: 'Email message body' },
    ],
    sampleArgs: {
      complaintId: 'CMP-6070',
      to: 'tayyabashakeel011@gmail.com',
      subject: 'Update on Complaint CMP-6070',
      message: 'Your complaint regarding Order-11 shoe size mismatch is In Progress with our Delivery Department.',
    },
  },
  {
    name: 'notify_manager',
    label: 'Notify Manager',
    nodeType: 'Gmail',
    operation: 'send: message',
    adminOnly: true,
    description: 'Sends an urgent escalation alert email to the Customer Service Manager.',
    parameters: [
      { name: 'complaintId', type: 'string', required: true, description: 'Escalated Complaint ID' },
      { name: 'summary', type: 'string', required: true, description: 'Summary for manager review (1 working day SLA)' },
      { name: 'priority', type: 'string', enumValues: ['High', 'Critical'], description: 'Urgency level' },
    ],
    sampleArgs: {
      complaintId: 'CMP-6070',
      summary: 'Review requested for Order-11 wrong shoe size exchange.',
      priority: 'High',
    },
  },
  {
    name: 'rag_policy_search',
    label: 'Search Policy Vector Store',
    nodeType: 'Vector Store',
    operation: 'retrieve: Simple Vector Store',
    adminOnly: false,
    description: 'Queries the Daraz Complaint RAG knowledge base for returns, refunds, delivery, SLA, and FAQs.',
    parameters: [
      { name: 'query', type: 'string', required: true, description: 'Natural language policy or FAQ question' },
    ],
    sampleArgs: {
      query: 'How long do debit card and COD refunds take?',
    },
  },
];
