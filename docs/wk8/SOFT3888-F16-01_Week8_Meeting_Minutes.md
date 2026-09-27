

# P27 \- Development of an AI-Assisted Collaborative
## Worldbuilding Platform for Game Design

| Group Formal Tag:  | SOFT3888\_F16\_01 |
| ----: | :---- |
| **Tutor Name:**  | Lin Zhang |
| **Client Name:**  | Frank |

### Group members details

### Group Members Details

| No. | Student Name | Student ID | Student Unikey | XP-Roles |
| --- | --- | --- | --- | --- |
| 1 | Ruiheng Shao | 540760716 | rsha0187 | Tracker |
| 2 | Yuchen Liu | 540761263 | yliu0603 | Manager |
| 3 | Fudong Chen | 540237920 | fche0907 | Doomsayer |
| 4 | Chengye Li | 540016705 | chli0861 | Usability Tester |
| 5 | Xuhao Qiu | 540254949 | xqiu0841 | Software Researcher |
| 6 | Xiang Li | 530216124 | xili7505 | Developer and Tester |
| 7 | Xieyu Huang | 540313453 | xhua0036 | Customer Liaison |

Everyone automatically gets the roles of developer and tester

**Submission Date:** 27/09/2026

| \# | Agenda Item | Description/ Comments | Decision/Action | Who? | Items for escalation |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **1** | What has been completed?  | A modified AI context prompt, which do not enforce a strong structure which triggers error; A modified AI context prompt, which allows AI to genereate multiple relations in a single prompt; Adding automated test report generation using make test-report | Pending Review | Implemented by Jason Liu | NA |
| **2** | What is in progress?  | A comment section for world; A modified collaboration workflow | Internal discussion | NA | NA |
| **3** | What is working well?  | Our team has a solid progress, we are working in a fast pace and everything is working well. |  |  |  |
| **4** | What needs improvement?  | NA |  |  |  |
| **5** | Reminders  | NA |  |  |  |
| **6** | What needs to be completed before the next meeting?  | The comment section for world |  |  |  |
| **7** | **What’s Next** |  |  |  |  |
| **…** | …..   |  |  |  |  |

## In-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 24/09/2026

**Venue:** Merewether Building

**Meeting Minute Taker:** Jason Liu

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** NA

### Main Discussions

- The implementation details of the comment section.
- The details of how to implement the collaborative workflow.

### Key Takeaways

- The world owner has discretionary control over all comments, including the ability to manage or remove inappropriate comments.
- Any user who has permission to view a world can leave comments on that world.
- The comment section will support collaboration by allowing users to provide feedback and discuss changes directly within a world.
- The collaborative workflow should clearly distinguish the permissions of owners, contributors, and viewers.

### What Happened

- The team discussed how comments should be created, displayed, and managed within a world.
- The team agreed that comment access should depend on whether a user has permission to view the world.
- The responsibilities of the world owner in moderating comments were clarified.
- The team also discussed how the existing role-based permission system can be integrated with the collaborative workflow.

### What’s Next

- Implement the comment creation, viewing, and deletion functionality.
- Connect comment permissions with the existing world access-control system.
- Implement owner moderation controls for comments.
- Further refine and test the collaborative workflow for owners, contributors, and viewers.
- Conduct testing to ensure users can only perform actions permitted by their assigned roles.

## Out-Tutorial Meeting

### Weekly Group Meeting Minutes

**Time:** 22/09/2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432 

**Meeting Minute Taker:** Jason Liu

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** NA

### Main Discussions

- This meeting served as a client demonstration, during which the team presented all functionalities developed so far.
- The team demonstrated the current system features and explained the progress made since the previous meeting.
- After the demonstration, the client provided feedback and suggested additional functionality to improve collaboration within the system.

### Key Takeaways

- The client requested a comment feature for worlds so that users can provide feedback and communicate within a world.
- The client also requested an improved collaborative workflow.
- Under the proposed workflow, changes made by collaborators should not take effect immediately.
- Any change made by a collaborator must first be reviewed and approved by the world owner before it is applied to the world.
- The team needs to determine how the approval process can be integrated with the existing role-based access and version control system.

### What Happened

- A rate limiter was implemented for the AI API to control the number of requests and reduce the risk of excessive API usage.
- The database schema was updated to provide a clearer and more structured relational representation of the system data.
- The team completed the client demonstration and received new requirements and feedback for the next stage of development.

### What’s Next

- The team will discuss the implementation approach for the client-requested comment functionality in the next meeting.
- The team will discuss and design the approval-based collaborative workflow, including how collaborator changes will be submitted, reviewed, approved, or rejected by the world owner.
- Responsibilities for implementing these features will be assigned to individual team members after the implementation approach has been agreed upon.


## Client Meeting

### Weekly Group Meeting Minutes

**Time:** 22/09/2026

**Venue:** https://uni-sydney.zoom.us/j/88163317432 

**Meeting Minute Taker:** Jason Liu

**Attendances:** Xuhao Qiu, Fudong Chen, Yuchen Liu, Ruiheng Shao, Xieyu Huang, Xiang Li

**Apologies:** NA

### Main Discussions

This meeting served as the client demo where team present every functionality developed so far to client.

### Key Takeaways

After the presentation, client provide two improvement:

- Comment for the world
- An improvement collaborative workflow, where every change made by collaborator need approval from world owner in order for their change to take effect

### What Happened

- rate limiter for AI API
- Change database schema for a better relational view

### What’s Next

Team should discuss on how to implement the client request functionality in the next meeting.

# Individual Progress Report

## Ruiheng Shao (540760716)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*

## Yuchen Liu (540761263)

**Goals** Modify the prompt to ensure a better generated result.

**Progress Made** 

- Improved prompt for generating relations
- Add automated test report

**Blockers to Progress/Issues** NA

## Fudong Chen (540237920)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*


## Chengye Li (540016705)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*


## Xuhao Qiu (540254949)

**Goals** *\[What were your goals? These should be the ones outlined in last week’s minutes\]*

**Progress Made** *\[What progress was made? Are the goals satisfied?\]*

**Blockers to Progress/Issues** *\[What stopped you from making progress? What issues need group or client decisions?\]*


## Xiang Li (530216124)

**Goals**

- Understand the updated client requirements and clarify my responsibilities for the next development stage.

**Progress Made**

- Attended the client demonstration and feedback meeting on 22 September and the tutorial meeting on 24 September.
- Participated in discussions about world commenting, owner moderation and the proposed approval workflow for collaborators' changes.


## Xieyu Huang (540313453)

**Goals**

- Maintain and improve the features I previously worked on.

**Progress Made**

- Performed routine maintenance and minor fixes on existing features.

**Blockers to Progress/Issues**

- No major blockers this week.
