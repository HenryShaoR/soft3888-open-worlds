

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

**Submission Date:** 30/08/2026

| \# | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | What has been completed?  | landing page and homepage | Approved and merged to main | Yuchen Liu | NA
| **1** | What has been completed?  | Email system | All is approved and merged to main branch. | Fudong Chen | NA |
| **1** | What has been completed?  | Toast notification and world creation | All is approved and merged to main branch. | Ruiheng Shao | NA |
| **1** | What has been completed?  | Recommendation System | All is approved and merged to main branch. | Chengye Li | NA |
| **2** | What is in progress?  | UI improvement aross multiples pages and systems | still in progress, not merged to main | Xuhao, Jason , Tristen, Henry | updated UI for email, landing page and home page|
| **3** | What is working well?  | We have well-utilised Agile and can deploy prototype on a weekly basis. | NA | All team members | NA |
| **4** | What needs improvement?  | Team involvement |  |  |  |
| **5** | Reminders  | NA | NA | NA | NA |
| **6** | What needs to be completed before the next meeting?  | UI update | NA | Handled by multiple team member |NA  |
| **6** | What needs to be completed before the next meeting?  | Guest Login | NA | Yuchen Liu | NA |
| **6** | What needs to be completed before the next meeting?  | Entity operation | NA | Chengye Li | NA |
| **7** | **What’s Next** |  |  |  |  |
| **…** | …..   |  |  |  |  |

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 28/08/2026

**Venue:** Merewether Building

**Meeting Minute Taker:** Yuchen Liu

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** 

### Main Discussions

Team discussed the main deliverable for the next week, but overall focus in on the presentation.

### Key Takeaways

NA

### What Happened

1. Tristan implement the user profile page
2. Xieyu added rate limit on endpoints
3. Xuhao refractor the position of the toast
4. Chengye finished the recommendation algorithm
5. Xuhao implement the landing page

### What’s Next

Finalise all operation on entity, and if have time we can start on generate relations onto entity.

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 23/08/2026

**Venue:** https://uni-sydney.zoom.us/j/8525725653

**Meeting Minute Taker:** Yuchen Liu

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xieyu Huang.

**Apologies:** Xiang Li

### Main Discussions

1. Discussion around Project Proposal and Scope, performing final read through and checking to ensure that there is no error
2. Discussion around the presentation, team reviewed other people's slide, and ensure that all slide are in high quality
3. Performed a mock presentation with timer
4. Discussion around development progress, ensure all member is up-to-date

### Key Takeaways

1. Project Proposal and Scope is fully completed and polished, Tristan Chen submit the document alongside with Acknowledgement of AI
2. Presentation takes around 11 minute without Li Xiang, presentation can be well capped in 12 minute constraint

### What Happened

1. From last week, the entire home page is implemented, all UI and button are working
2. Project Proposal and Scope document is completed

### What’s Next

1. As a group, we should continue focus on presentation, including preparing script, continue rehearsing on the presentation.
2. Chengye will focus on implementing Entity logics
3. Li will focus on Entity deletion


## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 25/08/2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432

**Meeting Minute Taker:** Yuchen Liu

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li, Xieyu Huang.

**Apologies:** 

### Main Discussions

Henry Shao present the prototype to Client include the newly developed features such as work creation.

### Key Takeaways

No key takeaways, client is satisfied with the progress.

### What Happened

1. Jason Liu developed the guest login functionality
2. Tristan changed the email UI

### What’s Next

Continue preparing for the upcoming presentation. But the overall goal for next week is to allow user to create entities, delete entities and update entities.

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals** 

- Complete entity viewing/editing/creation funtions
- Deploy to servers
- Store images in buckets instead of as base64 string

**Progress Made** 

- Improved entity pages UI to keep them consistent with the world pages
- Setup Azure Virtual Machine to host the backend
- Setup Cloudflare Workers & Pages to host the frontend
- Setup CI/CD pipelines for automated testing and delivery to the servers 
- Setup domain DNS records to route to the servers
- Setup SSL certificates for HTTPS communications
- Setup Cloudflare R2 bucket to store images
- Update image storing logics and schema to store images in the bucket and store the key

**Blockers to Progress/Issues** 

NA

## Yuchen Liu (540761263)

**Goals** Complete guest login

**Progress Made** 

The guest login is completed completed, it obtains a less privileged session token and works. In addition fixed some backend issue like Redis will rebuild everytime. In addition, writing report.

**Blockers to Progress/Issues** 

NA

## Fudong Chen (540237920)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*


## Chengye Li (540016705)

**Goals** Responsible for implementing funtions related to Entities.

**Progress Made** 
- Applied entity creation
- Applied recommandation engine
- Working on the rest of the functions related to entities

**Blockers to Progress/Issues** None


## Xuhao Qiu (540254949)

**Goals** 
- Complete the landing page
- complete the home page
- prepare the demo

**Progress Made**
- complete the landing page which supports the animation
- complete the home page functions including my worlds, liked, recent, search
- refactor the toast message

**Blockers to Progress/Issues** 
NA

## Xiang Li (530216124)

**Goals**

- Complete Entity deletion issue #90.
- Implement frontend deletion controls and integrate them with the soft-delete API.
- Ensure deleted entities remain accessible in historical world versions.

**Progress Made**

- Collaborated with Chengye Li on Entity deletion.
- Implemented the delete button, confirmation dialog, permission checking, and soft-delete API integration.
- Updated the Entity deletion endpoint documentation.
- Fixed historical-version navigation so deleted entities can still be viewed in previous versions.
- Completed backend and frontend validation. PR #111 was reviewed and merged into main, closing issues #90 and #113.

**Blockers to Progress/Issues**

- The original relation deletion task depended on unfinished Entity relation functionality, so the task was changed to Entity deletion.
- No remaining blockers for Entity deletion.


## Xieyu Huang (540313453)

**Goals**

- Implement rate limits for authentication endpoints.
- Implement entity relation functionality.

**Progress Made**

- Added IP and email rate limits using Redis.
- Added tests and endpoint documentation for rate limits.
- Implemented entity relation CRUD for backend and frontend.
- Added tests and endpoint documentation for entity relations.

**Blockers to Progress/Issues**

None

