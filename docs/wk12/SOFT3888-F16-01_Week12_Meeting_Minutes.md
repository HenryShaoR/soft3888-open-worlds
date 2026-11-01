# P27 - Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

| Group Formal Tag: | SOFT3888_F16_01 |
| ----: | :---- |
| **Tutor Name:** | Lin Zhang |
| **Client Name:** | Frank Lai |

**Week:** 12 (26 October - 1 November 2026)

**Status:** Draft for review. TBC fields and proposed action assignments need confirmation before submission.

### Group members details

| No. | Student Name | Student ID | Student Unikey | XP-Roles |
| :---: | :---: | :---: | :---: | :---: |
| **1** | Ruiheng Shao | 540760716 | rsha0187 | Developer and Tester |
| **2** | Yuchen Liu | 540671263 | yliu0603 | Developer and Tester |
| **3** | Fudong Chen | 540237920 | fche0907 | Developer and Tester |
| **4** | Chengye Li | 540016705 | chli0861 | Developer and Tester |
| **5** | Xuhao Qiu | 540254949 | xqiu0841 | Developer and Tester |
| **6** | Xiang Li | 530216124 | xili7505 | Developer and Tester |
| **7** | Xieyu Huang | 540313453 | xhua0036 | Developer and Tester |

Everyone automatically gets the roles of developer and tester.

**Submission Date:** TBC

Follow-up actions are proposed unless explicitly recorded as agreed; owners and deadlines remain subject to team confirmation.

| # | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | Final client demo | Presented the architecture, requirements, testing approach and deployed application on 27 October. | Record the client's feedback and remaining follow-up work. | Fudong Chen presented the architecture and testing; Yuchen Liu demonstrated the application. | None recorded. |
| **2** | Testing progress | The team reported completed unit and integration testing and described system checks against acceptance criteria. Formal UI testing and UAT were still pending at the demo. | Complete user testing and record tasks, feedback and outcomes. | Owner TBC. | Confirm the testing schedule and participants. |
| **3** | Client feedback | Frank was positive about the overall implementation and additional features beyond the initial scope. | Focus on polishing existing workflows, particularly registration and the AI assistant. | Owners TBC. | Positive feedback was not a formal acceptance decision. |
| **4** | Registration issue | The registration flow encountered an issue during the demo. An already-registered email was suggested as a possible explanation. | Investigate the cause and retest registration in the deployed environment. | Owner TBC. | Root cause and fix status need confirmation. |
| **5** | AI image generation | Image generation involved a long wait and a failure message; later, an image was reported as ready. | Check request handling and improve waiting, error and completion feedback. | Owner TBC. | Root cause and fix status need confirmation. |
| **6** | Final report | Xiang Li updated the NFR and personal contribution sections on 30 October. | Keep report claims consistent with testing evidence and remaining limitations. | Xiang Li for his sections; other section owners to confirm their updates. | Final UI/UAT results need to be confirmed before reporting completion. |
| **7** | What's next | Remaining work concerns testing, usability improvements and final documentation. | Confirm owners and deadlines for the follow-up actions below. | TBC. | Outstanding assignments and deadlines. |

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 30/10/2026

**Venue:** On campus

**Meeting Minute Taker:** TBC

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li and Xieyu Huang.

**Apologies:** None

**Discussion summary status:** Proposed wording based on this week's demo feedback and report work; confirm that the points below were discussed in this meeting.

### Main Discussions

- Reviewed the final client demo and Frank's feedback. The main follow-up areas were registration and the AI assistant experience.
- Discussed the remaining UI testing and UAT, including the need to record user feedback and task outcomes.
- Reviewed final-report preparation, including the NFR section and individual contributions. Discussed keeping completed work and outstanding evaluation clearly separated.

### Key Takeaways

- Focus on testing and polishing existing features during the final stage of the project.
- Keep testing claims in the final report consistent with the available results.
- Describe each member's own work clearly and retain links to supporting contributions.

### What Happened

- Reviewed the outcome of the client demo and the remaining follow-up areas.
- Checked progress on final-report sections and discussed what still needed confirmation before submission.

### What's Next

- Confirm the owners of the registration and AI-generation follow-ups. Deliverable: investigation notes and retest results.
- Confirm who will coordinate UI testing and UAT. Deliverable: a test plan, user feedback and recorded outcomes.
- Confirm outstanding report-section responsibilities. Deliverable: reviewed sections with supporting evidence and consistent testing status.

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 31/10/2026

**Venue:** Zoom

**Meeting Minute Taker:** TBC

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li and Xieyu Huang.

**Apologies:** None

**Discussion summary status:** Proposed wording based on this week's demo feedback and report work; confirm that the points below were discussed in this meeting.

### Main Discussions

- Followed up on the final-demo issues and discussed the need to confirm their causes and retest any fixes.
- Reviewed final-report preparation and the remaining information needed from testing and user feedback.
- Discussed keeping the final report, test documents and individual progress entries consistent with the work actually completed.

### Key Takeaways

- Record issues and retest results clearly instead of treating a successful demonstration as complete verification.
- Update UI/UAT status only when the corresponding results are available.
- Each member should complete and check their own individual progress entry.

### What Happened

- Reviewed the remaining testing and documentation work after the final client demo.
- Discussed consolidating report updates and checking individual entries before submission.

### What's Next

- Confirm owners and deadlines for the remaining technical and testing tasks. Deliverable: an agreed follow-up list with named owners.
- Ask each member to complete their own individual entry. Deliverable: the reviewed Week 12 meeting minutes.
- Check the report against the latest confirmed results. Deliverable: consistent descriptions of completed work and remaining limitations.

## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 27/10/2026, scheduled for 5:15-6:15 PM (Sydney time)

**Venue:** Zoom - https://uni-sydney.zoom.us/j/88163317432

**Meeting Minute Taker:** TBC

**Draft prepared by:** Xiang Li, using the meeting records.

**Attendances:** Frank Lai, Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li and Xieyu Huang.

**Apologies:** None

### Main Discussions

- Fudong Chen introduced the system architecture, user stories, acceptance criteria and testing approach. The architecture included separate frontend and backend components, session and access checks, caching, persistent storage and external AI and email services.
- Yuchen Liu demonstrated the publicly deployed application. The walkthrough covered guest access, public and private worlds, registration, login, password reset, AI-assisted world creation and image generation.
- The team also showed collaborator invitations, pending drafts, owner approval, version restoration, entity pages, knowledge graphs and saved AI conversations.
- The team reported completed unit and integration testing and described system testing against the acceptance criteria. Formal UI testing and user acceptance testing (UAT) were still pending. The plan was to invite users to try the application and collect feedback.
- Frank gave positive feedback on the overall implementation and the additional functionality beyond the original scope. He recommended further polishing of registration and the AI assistant experience.
- The registration flow encountered an issue. Ruiheng Shao suggested checking whether the email address had already been registered and continuing with an existing account while investigating.
- AI image generation took longer than expected and showed a failure message. Later in the demo, the team reported that an image was ready. Possible causes were discussed, but no confirmed diagnosis or completed fix was recorded.
- Frank said the project could be shown in portfolios and interviews and advised against commercial use. Ownership and any permission to publish the source code would need separate confirmation.

### Key Takeaways

- The client was pleased with the team's progress and the range of implemented features. His positive feedback was not a formal acceptance sign-off or a confirmed mark.
- The next priority is to improve the reliability and clarity of existing workflows, especially registration and AI generation.
- Automated testing and the demo do not replace UI testing and UAT. User feedback and task results still need to be collected.
- The final report should distinguish implemented features, reported test results and outstanding evaluation.

### What Happened

- Completed the final client demonstration and discussed the client's feedback.
- Presented the architecture, requirements and testing work before walking through the main application workflows.
- Encountered registration and image-generation issues during the demonstration. The available discussion did not establish their root causes or confirm that they had been fixed.
- Identified further testing and usability improvements for the final stage of the project.

### What's Next

The following are proposed follow-up actions. Owners and deadlines must be confirmed with the team before submission.

| Action | Responsible person | Deliverable | Due |
| :---- | :---- | :---- | :---- |
| Investigate and retest the registration issue in the deployed environment. | TBC | Reproduction steps, confirmed cause and retest results; a linked fix if required. | TBC |
| Investigate image-generation delays and inconsistent failure/completion feedback. | TBC | Findings, any required changes and regression results for waiting, failure and completion states. | TBC |
| Conduct UI testing and UAT with users. | TBC | Test tasks, participant feedback, outcomes and follow-up issues. | TBC |
| Review final documentation against the latest confirmed testing outcomes. | TBC | Updated report sections and a clear list of remaining limitations. | TBC |

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals**

To be completed by Ruiheng Shao.

**Progress Made**

To be completed by Ruiheng Shao.

**Blockers to Progress/Issues**

To be completed by Ruiheng Shao.

## Yuchen Liu (540671263)

**Goals**

To be completed by Yuchen Liu.

**Progress Made**

To be completed by Yuchen Liu.

**Blockers to Progress/Issues**

To be completed by Yuchen Liu.

## Fudong Chen (540237920)

**Goals**

To be completed by Fudong Chen.

**Progress Made**

To be completed by Fudong Chen.

**Blockers to Progress/Issues**

To be completed by Fudong Chen.

## Chengye Li (540016705)

**Goals**

To be completed by Chengye Li.

**Progress Made**

To be completed by Chengye Li.

**Blockers to Progress/Issues**

To be completed by Chengye Li.

## Xuhao Qiu (540254949)

**Goals**

To be completed by Xuhao Qiu.

**Progress Made**

To be completed by Xuhao Qiu.

**Blockers to Progress/Issues**

To be completed by Xuhao Qiu.

## Xiang Li (530216124)

**Goals**

- Keep my final-report sections clear and consistent with the latest project evidence and client feedback.

**Progress Made**

- Reviewed the final-demo feedback and the team's testing documents when updating the NFR section.
- Updated the NFR section on 30 October to reflect reported permission, cache and versioning test results, while keeping unverified performance, availability and user-testing outcomes separate.
- Revised my individual contributions section for clarity, retaining the PR links, completion dates and the scope of my work.


## Xieyu Huang (540313453)

**Goals**

To be completed by Xieyu Huang.

**Progress Made**

To be completed by Xieyu Huang.

**Blockers to Progress/Issues**

To be completed by Xieyu Huang.
