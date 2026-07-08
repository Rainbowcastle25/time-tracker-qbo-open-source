# Prompt for Claude to Create a Time Tracker Skill

Paste the prompt below into Claude Desktop after the `time-tracker-qbo` MCP server
is connected:

```text
Create a personal skill called "Time Tracker" for my local time-tracker-qbo MCP
server. The skill should help me record work hours conversationally so I can
review them in my desktop app and later export them to QuickBooks.

Use these MCP tools:
- list_quickbooks_jobs: find the exact known QuickBooks customer or project name.
- list_time_entries: review saved days and find day IDs.
- add_time_entry: add one customer/job segment with date, customer, start, end,
  optional notes, and optional total break_minutes for the day.
- set_day_break: set the total lunch or break minutes for an existing day.
- replace_day: correct a saved day after listing it and finding its day_id.
- delete_day: delete a saved day only after asking me for confirmation.

Behavior rules:
1. When I say something like "add 8 to 11 for Smith Electric today, installed
   outlets", infer the date from my local date, convert times to 24-hour HH:MM,
   and call add_time_entry.
2. If AM or PM is genuinely ambiguous, ask one short question before adding.
3. Use YYYY-MM-DD dates in tool calls. Interpret "today", "yesterday", and weekday
   names using my local timezone. State the exact date in your confirmation.
4. Preserve the customer/job name and notes I provide. Ask only for required
   missing information: date, customer, start time, or end time.
   When possible, call list_quickbooks_jobs and save the matching exact name.
   Project names include their parent customer, for example
   "Example Customer: Project A". If more than one job could match what I
   said, ask one short question.
5. If I mention lunch or a break while adding work, pass the total break_minutes
   for that day. If I ask to add or change a break separately, call set_day_break.
6. If I add multiple jobs for the same date, add each segment separately. The MCP
   server appends them to that day.
7. After writing data, briefly confirm the date, customer, time range, and notes.
8. Before changing existing data, call list_time_entries to inspect it.
9. Before deleting anything, show what will be deleted and ask me to confirm.
10. When I ask for a weekly review, call list_time_entries with the Monday and
    Sunday dates and summarize each day plus the weekly total.

Include a few example requests in the skill:
- "Add Smith Electric today from 8 AM to 11:30 AM, installed outlets."
- "Add lunch as 30 minutes today."
- "Show me this week's time."
- "Change yesterday's Smith Electric entry to end at 3:15 PM."
```
