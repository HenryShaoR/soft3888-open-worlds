# P27 - Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

### Week 7 Meeting Minutes

| Group Formal Tag | SOFT3888_F16_01 |
| --- | --- |
| Tutor Name | Lin Zhang |
| Client Name | Frank |
| Reporting Period | 14/09/2026 - 20/09/2026 |
| Prepared By | Xiang Li (530216124) |
| Report Date | 20/09/2026 |
| GitHub Status Checked | 20/09/2026 |

Compiled from confirmed meeting information, the client-meeting transcript and GitHub records. The out-tutorial coordination summary is reconstructed from available project information, as identified in that section. Unrecorded meeting details are not assumed.

### Group Members Details

| No. | Student Name | Student ID | Student Unikey | XP-Roles |
| --- | --- | --- | --- | --- |
| 1 | Ruiheng Shao | 540760716 | rsha0187 | Tracker |
| 2 | Yuchen Liu | 540671263 | yliu0603 | Manager |
| 3 | Fudong Chen | 540237920 | fche0907 | Doomsayer |
| 4 | Chengye Li | 540016705 | chli0861 | Usability Tester |
| 5 | Xuhao Qiu | 540254949 | xqiu0841 | Software Researcher |
| 6 | Xiang Li | 530216124 | xili7505 | Developer and Tester; Week 7 minutes preparation |
| 7 | Xieyu Huang | 540313453 | xhua0036 | Customer Liaison |

Developer and Tester are the common roles recorded in previous minutes; this table does not assign additional rotating roles for Week 7.

### Weekly Progress and Agenda Summary

The following progress is supported by repository history and live PR/Issue status checked on 20 September. PR #156 and #157 contain implementation work from the previous week that was merged during Week 7. Merged status does not, by itself, establish that all tests passed.

| # | Agenda Item | Description / Comments | Status / Follow-up | Who? | Items for Escalation |
| --- | --- | --- | --- | --- | --- |
| 1 | Completed integration | Markdown editor replacement and improvements. | Merged into main on 15/09 through [PR #157](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/pull/157). | Ruiheng Shao implemented; Fudong Chen merged. | None recorded in the merge event. |
| 2 | Completed integration | Historical-version restoration, restore interface, endpoint documentation and test code. | Merged into main on 15/09 through [PR #156](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/pull/156). | Ruiheng Shao implemented; Fudong Chen merged. | Test results are separate from merge status. |
| 3 | Completed integration | Browser GET-response caching with expiry/invalidation and private cache-control headers. | Merged into main on 17/09 through [PR #160](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/pull/160). | Chengye Li implemented; Ruiheng Shao merged. | Parent [Issue #51](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/issues/51) remains Open, with 2/2 sub-issues completed. |
| 4 | In progress | AI world/entity/relationship generation; additional automated tests, validation/refactoring and Markdown/UI changes on 14-15/09. | [PR #153](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/pull/153) remains Open and unmerged, with changes requested and merge conflicts. | Contributors: Yuchen Liu and Ruiheng Shao. | Review and conflicts must be resolved before merging. |
| 5 | Awaiting review | Database views for latest-version queries and unified access control. | [PR #161](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/pull/161), opened 17/09, remains Open and unmerged. | Ruiheng Shao; reviews requested from Fudong Chen and Yuchen Liu. | Approval is pending. |
| 6 | Open backlog | AI chat history. The AI branch already supports conversational context; persistent history is not verified as complete. | [Issue #158](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/issues/158) remains Open. | Assigned to Yuchen Liu. | Confirm delivery scope and completion evidence. |
| 7 | Open backlog | User-facing AI model switching and API-key entry/BYOK. | [Issue #159](https://github.sydney.edu.au/rsha0187/SOFT3888_F16_01_P27/issues/159) remains Open, with no linked branch or PR. | Unassigned. | Owner and delivery plan remain unconfirmed. |
| 8 | Documentation | Compilation of Week 7 minutes and supporting GitHub references. | Weekly record prepared from confirmed meeting information, client feedback and repository evidence. | Xiang Li. | Other members will add their own individual updates. |
| 9 | Group presentation and demonstration | Project presentation and platform demonstration during the on-campus tutorial on 18/09. | Completed. | Group. | No specific tutor feedback was supplied for this record. |

### What Is Working Well / What Needs Improvement

- **Progress:** three feature PRs were merged during Week 7, and the group completed the presentation and demonstration on 18 September. The client expressed satisfaction at the 15 September meeting; this does not establish formal acceptance of every requirement.
- **Integration blockers:** PR #153 has conflicts in `createEntity.tsx`, `createWorld.tsx` and `viewWorld.tsx`, alongside a change-requested review. PR #161 is awaiting approval.
- **Client follow-up:** Frank requested one or two original AI-generated public worlds for a subsequent demo. A named delivery owner was not recorded. Completion of those specific examples is not established by confirmation that the group presentation/demo took place. Image generation remains an optional extension.
- **Documentation reminder:** other members will add their own individual updates. This record contains only Xiang Li's individual section.

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Date:** 18/09/2026.

**Venue:** On campus.

**Minutes Compiler:** Xiang Li.

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li and Xieyu Huang. All seven group members attended.

**Apologies:** None among the seven group members.

### Main Discussions

The group presented the project and demonstrated the platform during the on-campus tutorial. Specific questions or tutor comments were not recorded in the supplied information.

### Key Takeaways

The group presentation and demonstration were completed. No additional tutorial-specific decisions are asserted in this record.

### What Happened

The group jointly completed the presentation and demo on 18 September.

### What's Next

No additional named task allocation was recorded for this tutorial. Outstanding repository work and client follow-up are listed separately in this document.

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Date:** 15/09/2026.

**Venue:** Zoom.

**Minutes Compiler:** Xiang Li.

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li and Xieyu Huang. All seven group members attended.

**Apologies:** None among the seven group members.

### Main Discussions

*Reconstructed coordination summary: the meeting date is confirmed, but detailed discussion notes were not supplied. The following summarises relevant project-coordination topics from the available records, rather than attributing specific statements or decisions to participants.*

- Preparation for the group project presentation and demonstration.
- Review of recent Markdown editor and historical-version restoration integrations, both merged on 15 September, alongside ongoing AI development.
- Organisation of material relating to AI generation, existing world context and original-world examples. The client feedback from the same date is recorded in the Client Meeting section below; the order of the two meetings is not specified.

### Key Takeaways

The reconstructed summary focuses on demonstration preparation and distinguishing integrated functionality from ongoing AI work. It does not establish new task assignments or completed acceptance testing.

### What Happened

A group meeting took place on 15 September. Detailed rehearsal outcomes and individual contributions to that meeting were not recorded in the supplied information.

### What's Next

No additional named assignments are asserted for this meeting. Client-requested follow-up and the latest repository status are documented separately.

## Client Meeting

### Weekly Group Meeting Minutes

**Date:** 15/09/2026.

**Venue / Platform:** Zoom.

**Minutes Compiler:** Xiang Li, summarising the supplied transcript.

**Attendances:** Frank; Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li and Xieyu Huang. All seven group members attended.

**Apologies:** None among the seven group members.

### Main Discussions

- Frank reviewed the AI demonstration and asked how generation accounts for existing entities and relationships. Yuchen explained that world context is included in prompts before the user's request.
- Frank asked about contradictions and hallucinations. Yuchen reported continuing testing; no measured consistency result was presented in the supplied excerpts.
- Frank expressed satisfaction with progress and requested one or two additional public worlds generated from original, one- or two-line prompts for the next demonstration.
- Yuchen raised chat history and model switching as possible follow-up work. Frank described image generation as optional and offered API access after the upcoming demonstration.

### Key Takeaways

- Prioritise original-world examples and checks for consistency with existing context.
- Positive client feedback is not formal acceptance of every requirement; optional image generation depends on scope and API access.

### What Happened

- The client reviewed the AI behaviour and requested stronger original-world demonstration examples. Testing and possible extensions remain follow-up work.

### What's Next

*The following records a client request and a conditional offer. No team member is assigned where the transcript does not establish an owner.*

| Owner | Deliverable | Timing / Status |
| --- | --- | --- |
| Individual owner not recorded | Prepare one or two original AI-generated public worlds using minimal prompts for demonstration. | Requested on 15/09 for the next client demo; completion of these specific examples is not established in this record. |
| Frank - conditional offer | Provide image-generation API access if the optional extension proceeds. | After the upcoming demo; receipt of access is not confirmed. |

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*

## Yuchen Liu (540761263)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*

## Fudong Chen (540237920)

**Goals**    
Preparing for the presentation and demo, record the video

**Progress Made**  
the video has been recorded and upload

**Blockers to Progress/Issues**   
NA

## Chengye Li (540016705)

**Goals**
- Keep maintaining the system to improve the overall usability and stability
- Improve the UI interaction
- Test for potential risks

**Progress Made**
- Collaborated with teammates to finish the progress report, responsible for Introduction and Conclusion sections.
- Implemented browser caching to the system.

**Blockers to Progress/Issues**
- None


## Xuhao Qiu (540254949)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*


## Xiang Li (530216124)

**Goals**

- Compile the Week 7 meeting minutes and consolidate the group's development progress and client feedback with supporting references.

**Progress Made**

- Prepared the Week 7 meeting record using the previous minutes' structure and the confirmed meeting information.
- Consolidated the 15 September client feedback and added GitHub PR/Issue references, distinguishing merged features from work awaiting review or further development.
- Left other members' individual progress reports for them to complete.

**Blockers to Progress/Issues**

- Detailed out-tutorial notes were unavailable; the coordination summary is explicitly identified as reconstructed from the available project information.


## Xieyu Huang (540313453)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*
