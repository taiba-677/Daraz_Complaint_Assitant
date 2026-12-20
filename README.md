# AI Complaint Management Assistant

An AI-powered complaint management system built with **n8n** and the **Model Context Protocol (MCP)**. Customers describe their issue in a natural chat message, and the AI agent categorizes it, sets its priority, assigns it to the appropriate department, records it, and sends an email confirmation, with no forms required.

---

## Overview

### Problem

Organizations receive complaints through multiple channels such as emails and messages, which makes them difficult to track, prioritize, and resolve.

### Solution

A chat-based AI assistant that manages the complete complaint lifecycle: submission, categorization, assignment, notification, tracking, and resolution. Complaint operations are exposed as tools through an **MCP Server Trigger** in n8n, and an **AI Agent** invokes them through an **MCP Client Tool**.

---

## Features

- Complaint submission in natural language
- Automatic complaint ID generation
- AI-based categorization and priority assignment
- Automatic routing to the relevant department
- Real-time complaint status tracking by ID
- Email notifications on submission and on every status update
- Escalation of urgent complaints with manager notification
- Retrieval-Augmented Generation (RAG) for policy-related queries such as returns, refunds, delivery, and support contacts
- Conversation memory for multi-turn interactions

---

## System Architecture

```
Frontend (JavaScript)
        |
n8n AI Agent (OpenAI + Simple Memory)
        |
MCP Client Tool
        |
MCP Server Trigger (complaint tools)
        |
Google Sheets + Gmail
```

| MCP Server Workflow | MCP Client / AI Agent Workflow |
|---|---|
| ![MCP Server](screenshots/Complaint_assistant_mcp_server.png) | ![MCP Client](screenshots/Complaint_assistant_mcp_client.png) |

---

## MCP Tools

| Tool | Function | n8n Implementation |
|---|---|---|
| `submit_complaint` | Submit a new complaint and generate a unique ID | Google Sheets: append row |
| `get_complaint` | Retrieve complaint details and status by ID | Google Sheets: read rows |
| `update_complaint` | Update complaint status or details | Google Sheets: append or update row |
| `assign_complaint` | Assign a complaint to the relevant department | Google Sheets: update Department column |
| `send_notification` | Send email notifications to customers | Gmail: send message |
| `list_complaints` | List complaints from the database | Google Sheets: read rows |
| `escalate_complaint` | Escalate a complaint | Google Sheets: append or update row |
| `notify_manager` | Alert a manager about an escalated complaint | Gmail: send message |
| Knowledge base search | Answer policy questions using RAG | Simple Vector Store + OpenAI embeddings |

---

## Database Schema

Each complaint is stored as a single row in Google Sheets.

| Column | Description |
|---|---|
| Complaint ID | Unique identifier (e.g., `CMP-1001`) |
| Customer Name | Name of the customer |
| Customer Email | Email address used for notifications |
| Order Number | Associated order |
| Seller Name | Seller of the product |
| Product Name | Product related to the complaint |
| Complaint Description | Customer's description of the issue |
| Category | Assigned by the AI (e.g., Delivery) |
| Department | Assigned department |
| Priority | Assigned by the AI |
| Status | Pending, In Progress, Resolved, etc. |
| Date Submitted | Submission timestamp |
| Last Updated | Last update timestamp |
| Staff Notes | Internal notes from staff |
| Resolution Summary | Final resolution details |

---

## Example Scenario

**User:** "I purchased a product, but it was delivered damaged. I want to submit a complaint."

| Field | Value |
|---|---|
| Complaint ID | CMP-1001 |
| Category | Delivery |
| Department | Delivery Department |
| Priority | Medium |
| Status | Pending |

A confirmation email is sent to the customer, who can later check the status of `CMP-1001` through the chat. Each status update by staff triggers a new email notification.

---

## Tech Stack

| Technology | Purpose |
|---|---|
| n8n | Workflow platform hosting the AI Agent, MCP server, and tools |
| MCP Server Trigger | Exposes complaint tools as an MCP server |
| MCP Client Tool | Connects the AI Agent to the MCP server |
| OpenAI | Chat model and embeddings for complaint understanding and RAG |
| Simple Vector Store | Stores knowledge base embeddings |
| Simple Memory | Maintains conversation context |
| Google Sheets | Database for complaint records |
| Google Drive | Hosts the knowledge base document |
| Gmail | Email notifications |
| JavaScript | Frontend chat interface |
