

# P27 \- Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

| Group Formal Tag:  | SOFT3888\_F16\_01 |
| ----: | :---- |
| **Tutor Name:**  | Lin Zhang |
| **Client Name:**  | Frank |

### Group members details

| No.  | Student Name  | Student ID  | Student Unikey  | XP-Roles |
| :---: | :---: | :---: | :---: | :---: |
| **1**  | Ruiheng Shao | 540760716 | rsha0187 | Doomsayer |
| **2**  | Yuchen Liu | 540671263 | yliu0603 | Owner |
| **3**  | Fudong Chen | 540237920 | fche0907 |  |
| **4**  | Chengye Li | 540016705 | chli0861 | Software Researcher |
| **5**  | Xuhao Qiu | 540254949 | xqiu0841 | Tracker |
| **6**  | Xiang Li | 530216124 | xili7505 | Customer Liasion |
| **7**  | Xieyu Huang | 540313453 | xhua0036 |  |
| **~~8~~** | — | — | — | — |

Everyone automatically gets the roles of developer and tester

**Submission Date:** 06/09/2026

| # | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | What has been completed? | Home page and world browsing features, including My Worlds, Recent and Liked sections | Completed and merged to main | Xuhao Qiu | NA |
| **2** | What has been completed? | Entity wiki structure | Completed and merged to main | Xuhao Qiu | NA |
| **3** | What has been completed? | Relationship CRUD operations | Completed and merged to main | Xieyu Huang | NA |
| **4** | What has been completed? | Entity related functions and version control, including creation, and editing | Completed and merged to main | Chengye Li | NA |
| **5** | What has been completed? | Fixed entity historical version and version label issues | Completed and merged to main | Xiang Li | NA |
| **6** | What is in progress? | Further UI improvements across multiple pages and systems | Still in progress | Multiple team members | NA |
| **7** | What is working well? | We have well-utilised Agile and are able to deliver functional updates on a weekly basis. | Continue the current development and review process | All team members | NA |
| **8** | What needs improvement? | Team involvement and coordination between related tasks | Improve communication and coordination during development | All team members | NA |
| **9** | Reminders | Keep GitHub issues and project documentation updated | Update issues and documentation after completing tasks | All team members | NA |
| **10** | What needs to be completed before the next meeting? | Relation UI upgrade | Complete and merge to main | Yuchen Liu | NA |
| **11** | What needs to be completed before the next meeting? | Image storage using S3 bucket | Complete and merge to main | Ruiheng Shao | NA |
| **12** | What needs to be completed before the next meeting? | Continue remaining UI improvements and core feature development | Complete and test planned tasks for the next iteration | Multiple team members | NA |

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 04/09/2026

**Venue:** Merewether Building

**Meeting Minute Taker:** Xieyu Huang

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** 

### Main Discussions

Team product demostration, tutor feedback gathering for proposal presentaion and team product, and progress report discussion.

### Key Takeaways

NA

### What Happened

1. Based on feedback from the previous presentation, we need to clearly show each team member’s individual responsibilities instead of simply listing everyone as developers.
2. We demonstrated the current working prototype and existing functions.
3. We also presented the entity knowledge graph, which is currently under development.

### What’s Next

Next, we will prepare the progress report, continue improving the existing functions, and start adding AI generation features.

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 03/09/2026

**Venue:** Fisher Library

**Meeting Minute Taker:** Xieyu Huang

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xieyu Huang, Xiang Li

**Apologies:** None

### Main Discussions

Current development progress, client feedback, and progress report preparation.

### Key Takeaways

The relationship UI needs improvement, and the team will start developing the AI function using Gemini.

### What Happened

1. We reviewed the client’s feedback on the relationship UI.
2. We discussed the progress of current features.
3. We discussed the tasks and structure of the progress report.
4. We decided to start the AI function using Gemini.

### What’s Next

Complete the relationship UI update, start the AI function, continue improving existing features, and prepare the progress report.

## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 02/09/2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432

**Meeting Minute Taker:** Xieyu Huang

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li, Xieyu Huang.

**Apologies:** 

### Main Discussions

Henry Shao present the prototype to Client include the newly developed features such as the entity relation creation and display.

### Key Takeaways

The UI of relationship needs promotions.

### What Happened

1. Improve the relationship editing UI by adding preset relationship options to help users think of and choose suitable relationships more easily.
2. Start integrating AI features using Gemini.
3. The client will review the results of the current AI implementation and then decide whether image generation should be added to the project scope.

### What’s Next

The overall goal for next week is the initiation of the Progress Report, AI-assistance service, and UI updates.

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals** 

Implement database caching. 

Research on available AI models.

**Progress Made** 

- Implemented database caching using Redis.
- Invalidate cache when the stored data is outdated.
- Reviewed pull requests and merged branches into main.
- Explored Gemini 3.5 Flash Lite as the text generation model during development; ChatGPT as text generation model and Mid-Journey as image generation model in production.


**Blockers to Progress/Issues** 

NA


## Yuchen Liu (540761263)

**Goals** 

- Work on progress report
- Work on AI functionality

**Progress Made** 

- Fixed the UI for relationship
- Implement the relationship template


**Blockers to Progress/Issues** 

NA


## Fudong Chen (540237920)

**Goals**  
Working on the progress report
propose the relational UI detail

**Progress Made**  
Define all the functionality requriement

**Blockers to Progress/Issues**  
hard to communicate with all the member and define all requirement in detailed


## Chengye Li (540016705)

**Goals** 
- Work on the progress report
- Prepare for the incoming demo for client
- Develop database caching

**Progress Made** 
- Completed the creation and editing functionalities of entities
- Completed the version control of entities

**Blockers to Progress/Issues** None


## Xuhao Qiu (540254949)

**Goals** 
- continue the the progress on the platform
- assist with writing the progressive report

**Progress Made**
- implemented the knowledge graph for the entity
- considered using some tools to generate image

**Blockers to Progress/Issues** 
NA

## Xiang Li (530216124)

**Goals**

- Replace the hard-coded home dashboard statistics with real data for the signed-in user.
- Test the changes and submit them for team review.

**Progress Made**

- Completed the dashboard update for issue #118, displaying the current user's world count, total views, and likes earned.
- Reused the existing user-profile API and added loading, guest, and error states.
- Completed ESLint and frontend build checks, and reviewed the page locally.
- Submitted PR #130, which was reviewed and merged into main.
- Claimed Search Page issue #134 and reviewed the existing search functionality.

**Blockers to Progress/Issues**

- No remaining blockers for the dashboard update.
- The scope of #134 still needs clarification: whether the search page should cover worlds only or also entities and users.

**Plans for Next Week**

- Clarify the scope of #134, implement the agreed functionality, and test it before requesting review.
- Contribute to the project progress report and prepare my allocated presentation and demo material.


## Xieyu Huang (540313453)

**Goals**

- Continue improving and promoting the features currently under his responsibility.
- Assist with preparing and writing the project progress report.

**Progress Made**

- Implemented entity relation CRUD for backend and frontend.
- Added tests and endpoint documentation for entity relations.
  
**Blockers to Progress/Issues**

None
