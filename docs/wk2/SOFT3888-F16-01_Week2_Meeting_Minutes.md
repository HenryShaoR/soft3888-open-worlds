

# P27 \- Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

| Group Formal Tag:  | SOFT3888\_F16\_01 |
| ----: | :---- |
| **Tutor Name:**  | Lin Zhang |
| **Client Name:**  | Frank |

### Group members details

| No.  | Student Name  | Student ID  | Student Unikey  | XP-Roles |
| :---: | :---: | :---: | :---: | :---: |
| **1**  | Ruiheng Shao | 540760716 | rsha0187 | Manager |
| **2**  | Yuchen Liu | 540671263 | yliu0603 | Doomsayer |
| **3**  | Fudong Chen | 540237920 | fche0907 | Tracker |
| **4**  | Chengye Li | 540016705 | chli0861 |  |
| **5**  | Xuhao Qiu | 540254949 | xqiu0841 | Customer Liaison |
| **6**  | Xiang Li | 530216124 | xili7505 |  |
| **7**  | Xieyu Huang | 540313453 | xhua0036 |  |
| **~~8~~** | — | — | — | — |

Everyone automatically gets the roles of developer and tester

**Submission Date:** DD/MM/2026

| \# | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | What has been completed?  | NA | NA | NA | NA |
| **2** | What is in progress?  | NA | NA | NA | NA |
| **3** | What is working well?  | NA | NA | NA | NA |
| **4** | What needs improvement?  | NA | NA | NA | NA |
| **5** | Reminders  | NA | NA | NA | NA |
| **6** | What needs to be completed before the next meeting?  | The first prototype and includes the login and the home page. | NA | Yuchen Liu and Henry Shap | NA |
| **7** | Artifact | Low-Fidelity Prototype | NA | Chengye Li | NA |
| **…** | …..   |  |  |  |  |

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 7 Aug 2026

**Venue:** H04.01.156

**Meeting Minute Taker:** Ruiheng Shao

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xiang Li, Xieyu Huang

**Apologies:** Xuhao Qiu

### Main Discussions

During the tutorial, we looked through all available projects and decided our top 5 preferences. The order of the final preferences is:

1. P5
2. P27
3. P21
4. P15
5. P18

### Key Takeaways

NA

### What Happened

NA

### What’s Next

Wait for confirmation of the project allocated; contact with the assigned client.

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 11 Aug 2026, after the client meeting

**Venue:** https://uni-sydney.zoom.us/j/89293847653

**Meeting Minute Taker:** Ruiheng Shao

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li, Xieyu Huang

**Apologies:** 

### Main Discussions

We have discussed about the client's requirements and possible tech stacks to use.

- Fudong proposed that we can use MySQL/PostgreSQL as our database;
- Yuchen proposed that we can use git-like system as the world version control tool;
- Ruiheng proposed that we can use React to build the frontend and FastAPI to build the backend.

### Key Takeaways

The tech stack is finalised. 
- React.js + TS is used to build the frontend; Tailwind CSS is used to apply styling;
- Python + FastAPI is used to build the backend API endpoints;
- PosgreSQL database is used as the DBMS.

### What Happened

NA

### What’s Next

* Chengyi is responsible for building a high-fidelity prototype using Figma;
* Yuchen and Ruiheng are responsible for developing the first web prototype using the Figma designs.
* FUdong Chen is responsible for producing the first version of database schema design

## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 11 August 2026

**Venue:** https://uni-sydney.zoom.us/j/89293847653

**Meeting Minute Taker:** Yuchen Liu

**Attendances:** Ruiheng Shao, Yuchen Liu, Fudong Chen, Chengye Li, Xuhao Qiu, Xiang Li, Xieyu Huang.

**Apologies:** NA

### Main Discussions

The first meeting with the client aimed for further clarification on the requirement provided. Our client first gave us a full description of the entire project including the project context and the functionalities he expected in the final product. Then, the following questions were asked:

1. What is a knowledge graph, are there any example of it?
2. Suppose we have a world setting, but the user provides a prompt that contradicts the setting; what should the system do?
3. How should the output be presented to users?
4. Regarding to the requirement “Community editing with version control and permission management”, following questions were asked:
   1. How can permission be set for a world, will it be similar to git?
   2. Can other users fork a World?
   3. What are some permissions that must be included?
5. Regarding to the requirement “Search, visualisation and documentation of the completed system”, following questions are asked:
   1. What should we search on, based on worldID or keywords?
   2. What should we visualise, the knowledge graph or generated asset?
   3. What should we document?
6. Are there any legal constraints that should be taken into consideration?
7. Should the generated content conforms with the game developing need? For example, generate a 3D Model that can be directly imported into Unreal Engine.
 
Then, the estimated project cost is also presented to the client.

### Key Takeaways

In general, we developed a basic understanding of the project, including its background, context, and purposes. We understand the major requirements and expected deliverables of this project. In addition, we identified the requirements and constraints that are fixed and cannot be changed, as well as the aspects where we have flexibility to make our own decisions. The clarification acts as part of the key takeaway and is listed as follows:

1. No legal regulation needs to be considered from a project perspective
2. A good example for reference is “World Anvil”
3. Client wishes us to deploy the product on localhost first
4. More development-specific takeaways
   1. No specific tech stack required
   2. Each world serves as a git-like system; all contributors can make changes to a world but must be permitted by world owners
   3. Forking a world is allowed, but must be permitted by world owners
   4. World settings, characters and all information should be available to users, and presented in the style of Wiki

### What Happened

A meeting was held with the clients to discuss the brief requirements and scope of the project.

### What’s Next

Schedule a catch-up meeting for further planning and prepare for the target deliverables for the next meeting.

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals**
- Lead the development team

**Progress Made**
- Established the database schema, set up the backend server
- Developed the logger decorator for all route endpoint
- Assisted in writing week 2 meeting minute


**Blockers to Progress/Issues** 
NA


## Yuchen Liu (540761263)

**Goals** 

- Assist Ruiheng Shao to develop the project prototype for the first iteration
- Writing week 2 meeting minute

**Progress Made**
- Finished writing week 2 meeting minute
- Developed the login interface, linked to backend and the database


**Blockers to Progress/Issues** 
NA


## Fudong Chen (540237920)

**Goals**  
Help with the schema design and sql construction.

**Progress Made**  
We choose to use postgre as our backend DB. The table name and corresponding attributes are decided. The create table sql is written. Implement the db.py that connect the backend to our db.

**Blockers to Progress/Issues**  
Chocie of db selection. How to design the table and each attribute as well as its field type.


## Chengye Li (540016705)

**Goals** 
- Finish the project scope & proposal with the teams
- Update the prototype based on the requirements

**Progress Made** 
- Made the first version of prototype

**Blockers to Progress/Issues** NA


## Xuhao Qiu (540254949)

**Goals**  working on the project scope and software requirements

**Progress Made** 
proposed some ideas and communicated with client to get futher understandings
get familiar with stack techs and prepared futher implementations 

**Blockers to Progress/Issues** 
some requirements may be modified according to the client's demands


## Xiang Li (530216124)

**Goals**

- Understand the project requirements and the client's expectations through the initial client meeting.
- Clarify the project scope and prepare for project planning and proposal writing.

**Progress Made**

- Participated in the tutorial, client meeting, and post-client group discussion.
- Reviewed and summarised the client's requirements concerning world creation, AI-assisted content generation, collaborative editing, permission management, search, and visualisation.
- Reviewed the agreed technology stack and followed up with teammates regarding the latest task allocation.
- Reviewed the Week 3 Project Scope and Proposal template.

**Blockers to Progress/Issues**

- No major blocker. The specific sections of the Project Scope and Proposal Report assigned to me still need to be confirmed.


## Xieyu Huang (540313453)

**Goals** contributed to the project proposal and project scope. 

**Progress Made** I looked through the template of the proposal. Have a fundamental understanding of project key features and deliverables.

**Blockers to Progress/Issues** One potential issue is that the AI-related features are planned to be implemented after Iteration 3. In particular, whether we include AI-based 3D model generation will depend on the client’s feedback and approval of our initial product. Therefore, the final project scope may need to be adjusted based on the client’s evaluation and the feasibility of the AI features.


