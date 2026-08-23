

# P27 \- Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

| Group Formal Tag:  | SOFT3888\_F16\_01 |
| ----: | :---- |
| **Tutor Name:**  | Lin Zhang |
| **Client Name:**  | Frank |

### Group members details

| No.  | Student Name  | Student ID  | Student Unikey  | XP-Roles |
| :---: | :---: | :---: | :---: | :---: |
| **1**  | Ruiheng Shao | 540760716 | rsha0187 | Manager, Developer, Tester |
| **2**  | Yuchen Liu | 540671263 | yliu0603 | Doomsayer, Developer, Tester |
| **3**  | Fudong Chen | 540237920 | fche0907 | Tracker, Developer, Tester |
| **4**  | Chengye Li | 540016705 | chli0861 | Developer, Tester |
| **5**  | Xuhao Qiu | 540254949 | xqiu0841 | Client Liaison, Developer, Tester |
| **6**  | Xiang Li | 530216124 | xili7505 | Developer, Tester |
| **7**  | Xieyu Huang | 540313453 | xhua0036 | Developer, Tester |
| **~~8~~** | — | — | — | — |

**Submission Date:** 21/08/2026

| \# | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | What has been completed?  | Low-Fidelity prototypes | Use Figma to generate a prototype of UI style and design | Chengye Li | Figma generated code cannot be completed used in the product |
| **2** | What has been completed?  | prototypes for the login and the home page | Implement frontend using React | Yuchen Liu and Henry Shao | NA |
| **2** | What has been completed?  | Feature: send email | Using Gmail account, conenct to the stmp service in our code base | Yuchen Liu,  Henry Shao, Fudong Chen | We need to use personal account and there is rate limit for that |
| **3** | What has been completed?  | Database transformation | Transfer database form localhost to supabase | Henry Shao | Couldn't connect to the database using direct connection string  |
| **4** | What is in progress?  | Email UI update | Write a formal and friendly message for user who use our system | Fudong Chen | NA |
| **5** | What needs improvement?  | Number of world cards displayed per row | world displayed for each row should be adjusted to four | NA | NA |
| **6** | Reminders  | supabase transfermation | everyone needs to switch to supabase in their code base | Everyone | NA |
| **7** | What needs to be completed before the next meeting? | World creation page | Show the world creation page and its functionality to client | Henry Shao, Yuchen Liu | NA |
| **8** | What needs to be completed before the next meeting? | Profile page | NA | Henry Shao | NA |

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 21/08/2026

**Venue:** Merewether Building

**Meeting Minute Taker:** Chengye Li

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** None

### Main Discussions
During tutorial, We discussed each member's individual abilities, assigned XP-role to each person, uploaded Deed-Pool and group contract, and shared the idea for project proposal.

### Key Takeaways

- Group proposal should follow the provided template and use Latex for the final submission to ensure a clear and professional presentation.
- Requests for new functionality should be created as GitHub Issues, and developers should take responsibility for implementing them by assigning or managing the relevant issues. 

### What Happened

- For last week, the project preference was discussed.
- Assign the github issue for gruop memeber
- Review the project proposal

### What’s Next

- The whole team will contribute to the project proposal
- Ruiheng Shao, Yuchen Liu, and Fudong Chen will contribute to the login and the home page.
- Everyone should proofread the proposal and proposed any change in Teams

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 15 August 2026

**Venue:** https://uni-sydney.zoom.us/j/89291560057

**Meeting Minute Taker:** Xieyu Huang

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xieyu Huang.

**Apologies:** Xiang Li

### Main Discussions

- Development team proposed the current prototype of the login page.
- Team discussed the work distribution on the document **Project Scope & Proposal Report**
    - Expected time of delivery 21 August
    - Team review on 21 August
    - Document is expected to be completed by 22 August


### Key Takeaways

- Google Docs will be used as a first tool for collaborative work
- Document will then be transfered to LaTeX

### What Happened

- For last week, the project preference was discussed.
- Divide the work for presentation and slides


### What’s Next

- Chengye Li, Xuhao Qiu, Xieyu Huang, Xiang Li will develop the document **Project Scope & Proposal Report** together
- Fudong Chen will complete the register page
- Ruiheng Shao will help the development team to get familiarise with the development framework, including Docker, Regis, React and Typescript
- Yuchen Liu will complete the send email functionality
- Each gruop memeber should claim one part to present and finish the slides.

## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 18 August 2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432

**Meeting Minute Taker:** Xieyu Huang

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li, Xieyu Huang.

**Apologies:** NA

### Main Discussions

- Login page and home page presentation to the client
- Client feedback on the UI layout
- Preferred number of world cards displayed per row
- Knowledge graph structure and database storage
- Minimum core deliverables of the project

### Key Takeaways

- Display four world cards per row
- Use nodes to represent world entities
- Use edges to represent relationships between entities
- Store both nodes and edges in the database
- Confirm wiki-style entity pages, search functionality, and AI-assisted content generation as the minimum core deliverables
- Continue development based on the confirmed requirements and client feedback

### What Happened

- From last week, Chengye Li developed a high-fidelity prototype of the login page and home page
- From last week, Yuchen Liu developed the login page and its revelant backend connection, as well as docker composition
- From last week, Ruiheng Shao and Fudong Chen established schema and implement the database

### What’s Next

The whole team is responsible for completing the slices for presentation before next tutorial.
Yuchen Liu is responsible for completing the landing page before the next iteration.
Fudong Chen is responsible for completing the email UI update before the next iteration.
The whole team is responsible for completing the world creation page before the next iteration.
The whole team is responsible for completing the profile page before the next iteration.
The whole team is responsible for improving the number and layout of world cards displayed per row before the next iteration.

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals** 

- Implement database schema for users to support user register and login.
- Implement world creation page.
- Implement logout functionality.

**Progress Made**

- Defined schema for users and worlds to support authentication and world storage and search ups.
- Created world creation page to collect attributes and image of a new world.
    - Implemented image upload functionality to upload world image (and entity images in later iterations).
    - Designed hardcoded templates for world description.
- Created database in Supabase.
- Created endpoint documentation for all current endpoints to define the inputs and outputs/errors.
- Designed world cards and used it in the home page.
- Replaced home page worlds placeholder with actual worlds from the database.
- Updated home page UI to display more world cards and simplified world tag filtering UI.
- Desigend MainLayout to avoid repeatedly including the header bar in every pages. 
- Implemented AuthContext to centralise authentication management across pages.
- Implemented logout functionality.
- Wrote deployment section.
- Rewrote objectives to be SMART without using tables.
- Rewrite/rephrase on all sections initial proposal.
- Transfer document to LaTeX.

**Blockers to Progress/Issues** 

Unable to connect to Supabase using the provided direct connection string. Resolved by using the transaction pooler connection string instead.


## Yuchen Liu (540761263)

**Goals** 

1. Project Prototype, including login page, home page, register page

**Progress Made** 

1. Completed the project prototype, login page, home page are all developed, with login page connected to backend.
2. Complete Feasibility Analysis
3. Significant rewrite on all sections initial proposal
4. Transfer document to LaTeX
5. Complete Acknowledgement of AI


**Blockers to Progress/Issues** 

NA


## Fudong Chen (540237920)

**Goals** *  
- Implement sending email moudules that can be used in Register and Forget password functionality.
- Hash the password

**Progress Made** *  
- Add one textbox to frontend for user to entering verification code.
- Write code to put the verification code and user credentail to Redis, supporting automatic deletion in 5 minutes
- Redesign the forget password functionality to reuse my send email moudules
- Hash the password using sha256 before storing into the db
- change the api_log decorator to make sure all the password is store after hashing in system log

**Blockers to Progress/Issues** *  
- When coding the Redis moudules for verification code usage, I need to offer two different mode, one for consuming the code and other for just simply check if the code is correct. These two stregty will corresponding to different scenario when using the code

## Chengye Li (540016705)

**Goals** 
- Finish the proposal with teams
- Find a solution of recommandation engine
- Update prototype based on the requirements

**Progress Made** 
- Impelment the Reset password function
- Implement the confirmation email sending after reseting the password
- Worked on group project proposal

**Blockers to Progress/Issues** 
- None


## Xuhao Qiu (540254949)

**Goals** 
- Contribute to proposal, including the scope, objectives, project technical feasibility, deliverables
- keep tracing progress, ensuring meet the client's demands

**Progress Made**
- review and make modification to scope, objectives
- provide technical feasibility details
- provide clear architecture
- consider deliverables carefully to deliver a clear production to the client&users

**Blockers to Progress/Issues**
- AI features may be discussed futher with client in the later version as required

## Xiang Li (530216124)

**Goals**

- Contribute to the Project Scope & Proposal Report, especially the Expected Outcomes and Risk Assessment sections.
- Review the client's feedback and ensure that the project scope and deliverables match the confirmed core requirements.

**Progress Made**

- Attended the client meeting and reviewed the feedback on the user interface, knowledge graph, and minimum core deliverables.
- Contributed to drafting and reviewing Section 5, including the project deliverables and implications.
- Completed a draft of Section 6, including the main project risks and mitigation strategies.
- Reviewed the proposal and identified inconsistencies in the project scope, resources, roles, and schedule.

**Blockers to Progress/Issues**

- No major blockers. Some details still require team confirmation, including the exact AI functions, the minimum Git-inspired version-control features, and the final deployment and resource plan.

## Xieyu Huang (540313453)

**Goals** 

- Complete the initial sections of the project proposal, including the introduction, objectives, project scope， team roles and responsibilities, the project milestones, and development timeline

**Progress Made** 
- Drafted the project introduction
- Drafted the project objectives
- Defined the project scope and out-of-scope items
- Drafted part of the project milestones and timeline

**Blockers to Progress/Issues** NA


