

# P27 \- Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

| Group Formal Tag:  | SOFT3888\_F16\_01 |
| ----: | :---- |
| **Tutor Name:**  | Lin Zhang |
| **Client Name:**  | Frank |

### Group members details

| No.  | Student Name  | Student ID  | Student Unikey  | XP-Roles |
| :---: | :---: | :---: | :---: | :---: |
| **1**  | Ruiheng Shao | 540760716 | rsha0187 | Tracker |
| **2**  | Yuchen Liu | 540671263 | yliu0603 | Manager |
| **3**  | Fudong Chen | 540237920 | fche0907 | Doomsayer |
| **4**  | Chengye Li | 540016705 | chli0861 | Usibility Tester |
| **5**  | Xuhao Qiu | 540254949 | xqiu0841 | Software Researcher |
| **6**  | Xiang Li | 530216124 | xili7505 | Developer & Tester |
| **7**  | Xieyu Huang | 540313453 | xhua0036 | Customer liason  |
| **~~8~~** | — | — | — | — |

Everyone automatically gets the roles of developer and tester

**Submission Date:** 13/09/2026

| \# | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | What has been completed?  | UI-UX update |Approved and merged to main | Yuchen Liu | NA |
| **2** | What has been completed? |New Version as default|Approved and merged to main | Ruiheng Shao | NA|
| **3** | What has been completed?  | Access Control |Approved and merged to main | Ruiheng Shao | NA |
| **4** | What has been completed?  | Knowledge Graph |Approved and merged to main | Chengye Li and Xuaho Qiu| NA |
| **5** | What has been completed?  | World Search page |Approved and merged to main | Xiang Li | NA |
| **6** | What is in progress?  | AI assistance in World Creation  | explore how to efficiently use AI | Yuchen Liu  | NA |
| **7** | What is in progress?  | Caching | still exploring | Ruiheng Shao  | NA |
| **8** | What is working well?  | Weekly rapid development | keep strong motivated  | ALL |  |
| **9** | What needs improvement?  | Teams communication on related parts |  Team should discuss technical details more frequently| ALL | NA  |
| **10** | Reminders  |Keep claiming issue  | update issue and make contribution  |ALL  | NA |
| **11** | What needs to be completed before the next meeting?  | AI world creation | complete first trial and merge it to main | Yuchen Liu | NA |


## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 11/09/2026, the 6th meeting

**Venue:** Merewether Building

**Meeting Minute Taker:** Xuhao Qiu

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** NA

### Main Discussions

Team progress demo, especially the refined knowledge graph. In addtion, discussed the progressive report and presentation with tutor to get the feedback.

### Key Takeaways

Several parts in the Progressive report could be polished.

### What Happened

* From last week a updated knowledge graph was completed and got great effect.  
* We also demonstated the whole functionalities we have so far.
* Got advice about report and presentation. 

### What’s Next

* Yuchen Liu is responsible for team to finish AI World Creation part by next week  
* Ruiheng Shao is responsible for team to work on the caching by next week.  

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 08/09/2026

**Venue:** PNR

**Meeting Minute Taker:** Xuhao Qiu

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** NA

### Main Discussions
Current development progress and report writing.

### Key Takeaways
We shall start the AI function using Gemini.

### What Happened

* We decided the part of report allocation
* We discussed the AI features.

### What’s Next

* All teammates start own part
  
## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 03/09/2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432

**Meeting Minute Taker:** Xuhao Qiu

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** NA

### Main Discussions

Demo of the knowledge graph.

### Key Takeaways

* Use external tools to support strong scalability.  

### What Happened

* From last week, knowledge graph was completed and presented to the client
* Discussed the technical ideas about AI creation with client  

### What’s Next
* Team is responsible for AI world creation feature by next week
* Team is responsible for report writing
* Team is responsible for discussing the version control.

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals** 

Implement access and version control

**Progress Made** 

- Implement access control system. Owner can grant other users with collaborator/viewer access
- Implement version control syste. Owner and collaborators can roll back to a previous version
- Updated UI of knowledge graph and UX on most pages.
- Refactored codes for maintainability.

**Blockers to Progress/Issues** 

NA

## Yuchen Liu (540761263)

**Goals** Develop the AI Functionality

**Progress Made** 

- AI Functionality for world creation is completed
- Writing section 7 of the progress report

**Blockers to Progress/Issues** 

AI Functionality is hard to implement. If I do not give AI a structured prompt then AI does not give a structure answer, but if AI give a structured answer it can on longer answer ordinary questions.

## Fudong Chen (540237920)

**Goals**  
- Init and finish the report

**Progress Made**  
- Refine the knowledge graph
- Define functional requirement and user story
- Finish section 2 of the report

**Blockers to Progress/Issues**  
- We have too much functions in our project which makes the fr and user story too long.


## Chengye Li (540016705)

**Goals**
- Browser caching
- Finish progress report
- Usability improvement for implemented features
- AI implementation

**Progress Made** 
- Optimised the logic of knowledge graph
- Relpace the placeholders with the real knowledge graph 

**Blockers to Progress/Issues**
- None


## Xuhao Qiu (540254949)

**Goals** 
- refine the knowledge graph
- explore AI generation

**Progress Made** 
- updated knowledge graph with Chengye Li's cooperation
- idea about how we use AI features

**Blockers to Progress/Issues** NA


## Xiang Li (530216124)

**Goals**

- Complete the world search page for issue #134, address review feedback, and merge the changes.
- Contribute to the non-functional requirements and my individual contribution section in the progress report.

**Progress Made**

- Completed the world search page and review updates. PR #141 was merged into main on 10 September 2026.
- Implemented keyword search, genre/tag filters, sorting, pagination and URL-synchronised search state using the team's existing world-search backend.
- Addressed review feedback by adding tag suggestions, keyboard-operable autocomplete and explanations of name/tag matches.
- The merged implementation includes 34 automated search/autocomplete tests, with documented build, targeted lint and synthetic-data browser checks.
- Contributed to Section 2.2 non-functional requirements and updated my individual contribution section with supporting PR references and completion dates.

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*


## Xieyu Huang (540313453)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*


