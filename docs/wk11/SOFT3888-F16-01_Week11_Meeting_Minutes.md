

# P27 \- Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

| Group Formal Tag:  | SOFT3888\_F16\_01 |
| ----: | :---- |
| **Tutor Name:**  | Lin Zhang |
| **Client Name:**  | Frank |

### Group members details

| No.  | Student Name  | Student ID  | Student Unikey  | XP-Roles |
| :---: | :---: | :---: | :---: | :---: |
| **1**  | Ruiheng Shao | 540760716 | rsha0187 |  |
| **2**  | Yuchen Liu | 540761263 | yliu0603 |  |
| **3**  | Fudong Chen | 540237920 | fche0907 |  |
| **4**  | Chengye Li | 540016705 | chli0861 |  |
| **5**  | Xuhao Qiu | 540254949 | xqiu0841 |  |
| **6**  | Xiang Li | 530216124 | xili7505 |  |
| **7**  | Xieyu Huang | 540313453 | xhua0036 |  |

Everyone automatically gets the roles of developer and tester

**Submission Date:** 25/10/2026

| \# | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | Regression testing after Week 10 | Follow up on the image-generation demo by checking cover generation, AI proposals, relationship creation and collaborative editing before the final demo | Prioritise failed workflows and retest affected features after fixes | All members | None |
| **2** | AI chat history | Henry Shao implemented conversation storage, history browsing and reopening previous chats, with backend endpoint tests | Check conversation search, general/world filters, deletion and resuming chats in the correct world | Henry Shao; all members testing | None |
| **3** | AI proposal action changes | Yuchen Liu simplified proposal actions, including the Accept Change-only update workflow, and updated action-handling tests | Check that accepting an entity update applies the proposed fields to the editor draft and that unrelated fields are preserved; review relationship update actions alongside creation actions | Yuchen Liu | None |
| **4** | Batch relationship creation | Yuchen Liu added AI proposals for multiple relationships between existing entities, individual review cards and Accept All | Test source/target selection, directed links, duplicate rejection and acceptance after reopening a conversation | Yuchen Liu; all members testing | None |
| **5** | Final demo and report preparation | Extend the Week 10 image-generation example into a complete worldbuilding workflow using chat history and relationship proposals | Prepare a repeatable demo script and summarise testing coverage and remaining limitations in the final report | All members | None |

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 23/10/2026

**Venue:** Tutorial room

**Meeting Minute Taker:** Yuchen Liu

**Attendances:** All

**Apologies:** None

### Main Discussions

- Reviewed the shift from Week 10's image-generation implementation to regression testing of the existing worldbuilding workflows.
- Reviewed Henry Shao's AI chat history work: saved conversations, searchable history, general/world filters, deletion and reopening a conversation in its original world.
- Reviewed Yuchen Liu's proposal action changes, including using only **Accept Change** for entity updates and applying accepted content to the editor draft before the user saves it.
- Discussed batch relationship creation from the world page, where the AI can connect existing entities without requiring one entity editor to be open.

### Key Takeaways

- Testing should cover complete user workflows rather than only checking that an AI response appears: request a proposal, review it, accept it, save where required and reopen the affected world or entity.
- Relationship batches need checks for the correct source and target, incoming/outgoing direction, duplicate or reversed mutual links, and the per-entity relationship limit.
- Image-generation regression checks should include blank prompts, unavailable generation services and preview failures, while keeping cover artwork optional when saving a world or entity.

### What Happened

- Reviewed the repository's automated checks for AI proposal actions, batch relationship validation, conversation storage and image-generation error handling.
- Walked through a batch example connecting a school entity to several house entities and adding rival relationships between houses, using separate review cards and **Accept All**.
- Discussed reopening a saved conversation and checking that accepted proposals retain their status so they are not applied a second time.
- Compared acceptance behaviour for updates and creation proposals, including when the user still needs to save an editor draft.

### What’s Next

- Continue regression testing after the latest AI chat and relationship changes, recording the reproduction steps and expected behaviour for each issue.
- Check **Accept All** after one relationship has already been accepted, and confirm that a failed save stops the remaining batch without duplicating successful relationships.
- Retest collaborative editing and version approval around AI-generated changes, especially stale versions and changes awaiting owner approval.
- Prepare the final demo script, presentation screenshots and report sections describing testing coverage and remaining limitations.


## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 20/10/2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432

**Meeting Minute Taker:** Chengye Li

**Attendances:** Fudong Chen, Yuchen Liu, Chengye Li, Xuhao Qiu, Xiang Li

**Apologies:** Xieyu Huang 

### Main Discussions

- Followed up on Week 10's plan to test the entire system before the final demo, with particular attention to image generation, AI-assisted editing and collaborative changes.
- Reviewed Henry Shao's newly implemented AI chat history and planned checks for loading, filtering, deleting and resuming saved conversations.
- Discussed Yuchen Liu's next changes to proposal actions and batch relationship creation, focusing on reducing confusing update actions and connecting multiple existing entities from one AI request.

### Key Takeaways

- Most remaining work should focus on testing, resolving issues and making existing features reliable for the demo.
- Creation and update proposals need clear behaviour: users should understand whether an action creates a saved record or changes a draft that still needs saving.
- Batch relationship proposals must identify both endpoints explicitly when generated from a world page and reject invalid or duplicate connections before acceptance.

### What Happened

- Broke the Week 10 image-generation follow-up into specific checks: blank creative-direction input, accepting or rejecting a preview, retaining the previous cover after a failure, and saving without generated artwork.
- Reviewed chat-history scenarios covering general conversations, world-specific conversations and resuming a previous discussion with its saved messages and proposals.
- Outlined relationship test cases using existing school and house entities, including directed membership links, mutual rival links, repeated pairs and missing entities.

### What’s Next

- Yuchen Liu to complete the proposal action changes and batch relationship workflow, with corresponding frontend and backend checks.
- Include Henry Shao's chat-history implementation in the next round of regression testing, especially proposal status after reopening a conversation.
- Check world/entity editing, image generation and collaborator approval together as part of the final demo rehearsal.
- Record remaining issues and use them to prioritise fixes and prepare the final report.


## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 20/10/2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432

**Meeting Minute Taker:** Chengye Li

**Attendances:** Fudong Chen, Yuchen Liu, Chengye Li, Xuhao Qiu, Xiang Li

**Apologies:** Xieyu Huang

### Main Discussions

- Followed up on the Week 10 image-generation demonstration by discussing how generated covers fit into creating and editing worlds and entities.
- Reviewed the move towards final testing, including AI error messages, optional cover artwork and preserving existing content when generation fails or a preview is rejected.
- Discussed the addition of saved AI chat history so users can revisit earlier worldbuilding ideas and continue a conversation in the relevant world.
- Outlined the planned batch relationship workflow: request several connections between existing entities, review each proposal and accept selected connections or the remaining batch.

### Key Takeaways

- The final demo should show a connected worldbuilding task: open a world, create or update content with the AI, review relationships and revisit the conversation history.
- Test cases should include failure and recovery paths, including invalid relationship endpoints, repeated links and unavailable image generation.
- Week 10's implemented features should receive further testing and polish alongside the recent chat improvements.

### What Happened

- Reviewed the image-generation flow from creative-direction input to preview, acceptance and saving the world or entity, including the option to reject a generated cover.
- Discussed how saved conversations can retain earlier prompts, AI responses and proposal actions for later review.
- Used a school-and-houses example to describe the planned relationship batch, distinguishing directed membership links from mutual rival connections.
- Reviewed how final testing, demo preparation and the report would build on the features demonstrated in Week 10.

### What’s Next

- Continue testing the existing features and retest issues after fixes.
- Include chat history and batch relationship creation in the final demo once their user workflows have been checked.
- Prepare example worlds, entities and prompts so the client demonstration can follow a repeatable sequence.
- Document tested scenarios, known limitations and any unresolved issues in the final report.

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals** Finalise project

**Progress Made** 

- Implement AI chatbot history

**Blockers to Progress/Issues** NA

## Yuchen Liu (540761263)

**Goals**

**Progress Made**

- Focused on testing existing system features and reviewing issues before the final demo.
- Updated AI proposal actions so entity and relationship updates show only **Accept Change**.
- Worked on batch relationship creation to support creating multiple relationships in one workflow.

**Blockers to Progress/Issues**

## Fudong Chen (540237920)

**Goals** Reprot writing and system testing

**Progress Made** 
- draft the section 2
- no unexpected behaviour from system test

**Blockers to Progress/Issues** N/A

## Chengye Li (540016705)

**Goals**
- Keep maintaining the system to improve the overall usability and stability
- Test for potential risks

**Progress Made**
- Routine maintenance applied

**Blockers to Progress/Issues** 
- NA

## Xuhao Qiu (540254949)

**Goals**
- Regression testing 

**Progress Made**
- everything is fine

**Blockers to Progress/Issues**
-NA

## Xiang Li (530216124)

**Goals**
- Ensure requirements and individual contributions are supported by repository evidence.

**Progress Made**
- Prepared and added the final report’s NFR subsection, covering security, usability, performance, reliability, data integrity and auditability.
- Reviewed existing implementation and test evidence on GitHub for backend permissions, API logging and performance optimisations, distinguishing implemented mechanisms from unverified performance targets.


## Xieyu Huang (540313453)

**Goals**

- Maintain and improve the features I previously worked on.

**Progress Made**

- Performed routine maintenance and minor fixes on existing features.

**Blockers to Progress/Issues**

- No major blockers this week.

