import type { RagSection } from '../src/shared/types.ts';

export const RAG_SECTIONS: RagSection[] = [
  {
    id: 'org-overview',
    title: 'Organization & Assistant Overview',
    category: 'Overview',
    keywords: ['daraz', 'pakistan', 'about', 'prototype', 'official', 'help center', 'demo'],
    content: `Daraz Pakistan (daraz.pk) AI Complaint Management Assistant is a demo/prototype complaint system modeled on Daraz marketplace customer complaints. It helps customers submit complaints, receive a unique Complaint ID (CMP-XXXX), track status, and receive email updates. It is NOT the official Daraz support system — for official help use the Daraz Help Center on daraz.pk.

Every complaint is stored as one row in Google Sheets, and staff status updates trigger email notifications via Gmail.`,
  },
  {
    id: 'support-hours',
    title: 'Support Hours & Official Contact Details',
    category: 'Overview',
    keywords: ['hours', 'helpline', 'phone', 'contact', 'email', 'dex', 'live chat', 'ask daz', 'sunday'],
    content: `Support Hours:
- AI Complaint Assistant: Available 24/7
- Daraz helpline: Monday to Saturday, 10:00 AM – 6:00 PM (closed Sunday)
- Daraz live chat: Every day, 10:00 AM – 6:00 PM
- Ask Daz automated help: Available any hour
- DEX (Daraz Express) hotline: Monday to Saturday, 10:00 AM – 6:00 PM
- Complaints submitted outside working hours are reviewed on the next working day.

Publicly Listed Official Daraz Contacts:
- Helpline: +92 21-111-132729
- Customer care email: customer.pk@care.daraz.com
- DEX hotline: +92 213-828-2276
- DEX email: dex.pk@daraz.com
- Website: www.daraz.pk
- DEX parcel tracking: dex.com.pk/tracking
- Demo sender email: complaints@daraz-demo-example.com`,
  },
  {
    id: 'how-to-submit',
    title: 'How to Submit a Complaint & Required Info',
    category: 'Submission',
    keywords: ['submit', 'required', 'name', 'email', 'order number', 'complaint id', 'cmp', 'format', 'photos'],
    content: `How to Submit:
1. Describe your problem in chat or via the Complaint Form.
2. Provide your full name and email address for updates.
3. Share your Daraz order number, seller/store name, product name, and delivery date if available.
4. The assistant identifies category and priority, saves the row, generates a unique ID (CMP-1001, CMP-1002, ...), assigns the department, and sends a confirmation email.

Required Information:
- Full name (required)
- Email address (required)
- Description of the problem (required)
- Recommended: Order number, Seller/store name, Product name, Date of delivery or incident, Photos/video for damaged or wrong items.

ID Format: CMP-XXXX starting from CMP-1001. IDs are never reused.`,
  },
  {
    id: 'categories-departments',
    title: 'Complaint Categories & Departments',
    category: 'Routing & SLA',
    keywords: ['category', 'department', 'delivery', 'quality', 'billing', 'refund', 'seller', 'cancellation', 'it', 'routing'],
    content: `Categories & Auto-Assigned Departments:
1. Delivery (late delivery, damaged on delivery, missing parcel, wrong item, rider behavior, marked delivered not received) -> Delivery Department
2. Product Quality (defective, not working, fake/non-original, not as described, missing parts) -> Quality Assurance Department
3. Billing & Payment (charged twice, wrong amount, payment deducted without order, voucher not applied) -> Billing Department
4. Refund & Returns (return rejected, refund not received/delayed, pickup not happening) -> Refunds Department
5. Seller Issue (unresponsive seller, refusing return, wrong product, seller cancelled) -> Seller Support Department
6. Order Cancellation (cancellation not processed, cancelled without reason) -> Customer Service Department
7. Customer Service (rude support, no response to earlier complaint) -> Customer Service Department
8. Technical / Account Issue (app/website errors, login problems, locked account) -> IT Support Department
9. Other -> Customer Service Department`,
  },
  {
    id: 'priority-sla',
    title: 'Priority Levels, Response Targets & Resolution Times',
    category: 'Routing & SLA',
    keywords: ['priority', 'low', 'medium', 'high', 'critical', 'sla', 'response time', 'resolution time', 'working days', 'hours'],
    content: `Priority Levels & Targets:
- Low (minor inconvenience, packaging issue, rider feedback, no money lost): First response 3 working days · Resolution target 7 working days
- Medium (damaged product, wrong item, late delivery, fake listing): First response 2 working days · Resolution target 5 working days
- High (charged twice, delayed refund, wrongly rejected return, marked delivered not received): First response 1 working day · Resolution target 3 working days
- Critical (safety risk, product overheating/fire, fraud, unauthorized transaction): First response 4 working hours · Resolution target 24 hours

Escalation: Missed target response time, disputed resolution, or critical issue escalates to the Customer Service Manager (1 working day response).`,
  },
  {
    id: 'statuses-roles',
    title: 'Complaint Statuses & Role Permissions',
    category: 'Routing & SLA',
    keywords: ['status', 'pending', 'assigned', 'in progress', 'awaiting customer', 'escalated', 'resolved', 'closed', 'rejected', 'role', 'admin'],
    content: `Complaint Statuses:
- Pending: Received and saved, waiting for review (all new complaints start Pending)
- Assigned: Sent to the responsible department
- In Progress: Staff are working on it
- Awaiting Customer: More information needed from the customer
- Escalated: Moved to a senior manager
- Resolved: A solution has been provided
- Closed: Finished, no further action
- Rejected: Not accepted, with the reason emailed

Who Can Do What:
- Customers (Simple User): submit complaints, check status, receive emails. Cannot change the status of a complaint.
- AI Assistant: understand complaints, set category and priority, assign department, send confirmation.
- Admin / Support Staff & Managers: update status, reassign department, adjust priority, add staff notes, write resolution summary, escalate, notify manager.`,
  },
  {
    id: 'return-policy',
    title: 'Daraz 14-Day Return Policy & Change of Mind',
    category: 'Policies',
    keywords: ['return', '14 days', 'change of mind', 'packaging', 'warranty', 'shipping charge', 'pickup', 'electronics', 'phone', 'beauty'],
    content: `Return Policy Summary:
- Return requests can be initiated within 14 days of delivery (not possible after 14 days).
- Valid reasons: item damaged, defective, incorrect, or incomplete at delivery.
- Return shipping back to Daraz has NO charge.
- Pack in original packaging without putting tape or stickers directly on the manufacturer's box.
- Courier pickup is expected within about 5 days. Keep your return tracking number.
- After the 14-day period, claim brand or seller warranty from the authorized service center if eligible.

Change of Mind Exclusions (NOT accepted):
- Phones and tablets (considered activated once SIM inserted or Wi-Fi connected)
- Batteries and chargers
- Earphones and headsets
- Beauty and personal care products (makeup, fragrance, creams, supplements)
- Daraz Like New items, and select sports and bags categories`,
  },
  {
    id: 'refund-times',
    title: 'Refund Timelines & Payment Methods',
    category: 'Delivery & Payments',
    keywords: ['refund', 'time', 'cod', 'cash on delivery', 'wallet', 'card', 'debit', 'credit', 'hbl', 'easypaisa', 'jazzcash', 'emi', 'unionpay'],
    content: `Approximate Refund Times (starting AFTER quality check is complete):
- Cash on Delivery (COD): Daraz Wallet, about 30 minutes (withdrawable to bank account)
- Debit or credit card: card payment reversal, about 10 working days
- HBL direct transfer: HBL account, about 5 working days
- Refund vouchers are sent to the email registered on Daraz.
- Refund delays beyond stated timelines can be submitted as a High priority complaint.

Supported Payment Methods:
Cash on Delivery, Visa and Mastercard, Easypaisa, JazzCash, Daraz Wallet, UnionPay, HBL payment options, Easy Monthly Installments (EMI).`,
  },
  {
    id: 'delivery-info',
    title: 'DEX Delivery Times & Parcel Tracking',
    category: 'Delivery & Payments',
    keywords: ['delivery', 'dex', 'karachi', 'province', 'late', 'tracking', 'code', 'scam', 'lost'],
    content: `Delivery Information:
- Daraz Express (DEX) items arrive in about 1 to 6 working days across Pakistan.
- Inside Karachi / eligible local areas: DEX aims for delivery within 24 hours.
- Between provinces: within 72 hours in eligible locations.
- Late delivery alone does not qualify for a refund, though you may submit a complaint if it caused an issue.
- Lost or damaged parcels in transit trigger an internal DEX investigation.
- Security reminder: Genuine couriers do not ask you to share a verification code by text before delivery.`,
  },
  {
    id: 'workflow-stack',
    title: 'n8n MCP System Architecture & Tools',
    category: 'Workflow',
    keywords: ['n8n', 'mcp', 'tools', 'google sheets', 'gmail', 'vector store', 'rag', 'ai agent'],
    content: `Technology Stack & Workflow:
- n8n hosts the AI Agent workflow (rag mcp client) and MCP Server Trigger workflow.
- Production MCP URL: https://ghkd.app.n8n.cloud/mcp/bdc6073a-ac33-4a11-9170-d6c8eedbdb49
- 9 Connected Tools: submit_complaint, get_complaint, list_complaints, update_complaint, assign_complaint, escalate_complaint, send_notification, notify_manager, Simple Vector Store1 (RAG).
- Google Sheets stores one row per complaint across 15 columns.
- Gmail sends confirmation, status update, awaiting-info, resolution, and manager escalation emails.`,
  },
  {
    id: 'faq-list',
    title: 'Frequently Asked Questions',
    category: 'FAQ',
    keywords: ['faq', 'question', 'withdraw', 'spam', 'ai deciding', 'damaged', 'wrong item', 'account'],
    content: `Q: Is this the official Daraz complaint system?
A: No. It is a prototype AI complaint assistant modeled on Daraz customer complaints.

Q: Do I need a Daraz account to submit a complaint here?
A: No. Only your full name and email address are required.

Q: My product arrived damaged or wrong. What should I do?
A: Submit a complaint here and raise a return request in the Daraz app within 14 days of delivery with photos of the item and packaging.

Q: Is the AI deciding my complaint?
A: No. The AI only categorizes, prioritizes, and routes it. Human staff review and resolve it.

Q: I did not get my confirmation email.
A: Check your spam folder, then contact support with your name and submission time.

Q: Can I withdraw a complaint?
A: Yes. Provide your Complaint ID and request closure.

Q: Privacy & Data retention?
A: Only information needed to resolve the complaint is collected. Records are accessible to authorized staff only and kept for 12 months after closing.`,
  },
];

export function searchRagSections(query: string, limit = 4): RagSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return RAG_SECTIONS.slice(0, limit);

  const tokens = q
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const scored = RAG_SECTIONS.map((section) => {
    const titleLower = section.title.toLowerCase();
    const contentLower = section.content.toLowerCase();
    let score = 0;

    if (contentLower.includes(q)) score += 10;
    if (titleLower.includes(q)) score += 12;

    for (const token of tokens) {
      if (titleLower.includes(token)) score += 5;
      if (section.keywords.some((kw) => kw.includes(token))) score += 4;
      if (contentLower.includes(token)) score += 2;
    }

    return { section, score };
  });

  const matched = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.section);

  return matched.length > 0 ? matched : RAG_SECTIONS.slice(0, 3);
}

export function buildFullRagContext(): string {
  return RAG_SECTIONS.map((s) => `### ${s.title}\n${s.content}`).join('\n\n');
}
