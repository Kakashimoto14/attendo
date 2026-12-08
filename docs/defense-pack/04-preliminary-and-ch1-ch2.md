# Attendo Manuscript — Preliminary Pages, Chapter 1 and Chapter 2

> **Drafting conventions (not printed in the DOCX).** The structure follows the official *BSIT Integrated Final Project Technical Documentation Guide* of the Colegio de Montalban Institute of Computing Studies. Table titles appear above tables and figure captions below figures. Numbering restarts in each chapter. Subject tags such as **(IM)** or **(IAS)** show where each integrated subject is addressed. Underscore lines on the title page and approval sheet are intentional blanks to be completed by hand.

# TITLE PAGE

COLEGIO DE MONTALBAN

Institute of Computing Studies

Rodriguez, Rizal

INTEGRATED FINAL PROJECT

TECHNICAL DOCUMENTATION AND SYSTEM DEVELOPMENT MANUSCRIPT

WEB-BASED ATTENDANCE MONITORING SYSTEM WITH SELF CHECK-IN FOR COLEGIO DE MONTALBAN (ATTENDO)

Submitted by:

______________________________

______________________________

______________________________

______________________________

______________________________

Submitted to:

Anndrea Fatimah Fermin — ITINFOM, Information Management

Michael Mades — ITIASE1, Information Assurance and Security

Cherilyn Lamadora — ITHUMCI, Human-Computer Interaction

Jonathan Pascual — ITELEC3, Integrative Programming and Technologies 2

Gretchen Flores — ITADBMS, Advanced Database Management System

Gretchen Flores — ITAPPSD, Application Development

In Partial Fulfillment of the Requirements for the Subjects:

Information Management

Information Assurance and Security

Human-Computer Interaction

Integrative Programming and Technologies 2

Advanced Database Management System

Application Development

Academic Year 2026–2027

# APPROVAL SHEET

This integrated final project entitled "Web-Based Attendance Monitoring System with Self Check-In for Colegio de Montalban (Attendo)", prepared and submitted by the proponents named on the title page, in partial fulfillment of the requirements in Information Management, Information Assurance and Security, Human-Computer Interaction, Integrative Programming and Technologies 2, Advanced Database Management System, and Application Development, has been examined and is recommended for acceptance and approval.

Table P.1. Approval of the subject instructors

| Subject | Instructor | Signature | Date |
| --- | --- | --- | --- |
| ITINFOM — Information Management | Anndrea Fatimah Fermin | | |
| ITIASE1 — Information Assurance and Security | Michael Mades | | |
| ITHUMCI — Human-Computer Interaction | Cherilyn Lamadora | | |
| ITELEC3 — Integrative Programming and Technologies 2 | Jonathan Pascual | | |
| ITADBMS — Advanced Database Management System | Gretchen Flores | | |
| ITAPPSD — Application Development | Gretchen Flores | | |

# ACKNOWLEDGMENT

The proponents express their sincere gratitude to the subject instructors of the Institute of Computing Studies — Ms. Anndrea Fatimah Fermin, Mr. Michael Mades, Ms. Cherilyn Lamadora, Mr. Jonathan Pascual and Ms. Gretchen Flores — for the guidance, feedback and patience they extended throughout the development of Attendo. Their instruction in information management, information security, human-computer interaction, integrative programming, database management and application development shaped every part of this project.

We also thank the Colegio de Montalban and its Institute of Computing Studies for the learning environment and the opportunity to apply our knowledge to a problem that we experience every day as students. We are grateful to our classmates for their encouragement, and to our families for their understanding and support during the long hours of building, testing and writing.

Above all, we thank the Almighty God for the wisdom, strength and perseverance that made the completion of this work possible.

# ABSTRACT

Attendance at Colegio de Montalban is commonly recorded through roll calls or paper sign-in sheets, which consume class time, permit proxy signatures and are difficult to consolidate. This project developed Attendo, an integrated progressive web application (PWA) for QR-based self check-in. Instructors use a React web portal to create classes, share invitation codes, start attendance sessions and display a QR code that the server replaces every 30 seconds. Students register, join classes and check in by scanning the code with the camera of a phone or computer through the installable student portal; an Android companion application provides the same functions. A Python FastAPI service verifies Firebase Authentication tokens, enforces role, ownership and enrollment rules, and stores data in Google Cloud Firestore through transactions that prevent duplicate attendance. Ending a session marks absent students automatically, corrections keep an audit history, and reports export to Excel. The system is deployed on Vercel at https://attendo-jade.vercel.app. All 116 backend and 49 web automated tests passed, and a 42-request Postman collection run against production passed all 57 assertions, confirming authentication, authorization, validation, QR-replay protection and database persistence. Lighthouse accessibility, best-practices and SEO scores reached 100 on all audited pages. A usability survey was not conducted because of time constraints; the System Usability Scale procedure is demonstrated with clearly labelled illustrative data only. The project integrates six information technology subjects in one working system.

**Keywords:** attendance monitoring, QR code, self check-in, progressive web application, FastAPI, Cloud Firestore

# TABLE OF CONTENTS

# LIST OF FIGURES

# LIST OF TABLES

# LIST OF APPENDICES

Appendix A — System Screenshots

Appendix B — API Documentation

Appendix C — Postman Testing Evidence

Appendix D — Database Documentation

Appendix E — Security Testing Evidence

Appendix F — HCI Evaluation Instrument and Results

Appendix G — User Manual

Appendix H — Installation and Deployment Guide

Appendix I — Repository and Project Files

# CHAPTER 1 — PROJECT OVERVIEW AND INTRODUCTION

## 1.1 Introduction

Attendo is a progressive web application (PWA) that lets instructors of Colegio de Montalban take class attendance by displaying a short-lived QR code, and lets students record their own attendance by scanning that code. The application has two portals that share one backend: an instructor portal for managing classes, sessions and records, and a student portal through which students register, join classes and check in from the browser of a phone or computer. Both portals can be installed from the browser. An Android companion application offers the student functions as a native application.

The project is the integrated final output for six Bachelor of Science in Information Technology subjects. Table 1.1 summarises the contribution of each subject and where its evidence appears in this manuscript.

Table 1.1. Subject integration matrix

| Subject | Contribution to Attendo | Evidence in this manuscript |
| --- | --- | --- |
| Information Management (IM) | Information requirements, attendance process and data flow, organisation of classes, sessions and records, Excel reports | Sections 2.3, 2.7, 3.3; Appendix D |
| Information Assurance and Security (IAS) | Authentication, authorization, validation, data protection, hashed expiring QR tokens, application security | Sections 3.7, 4.6, 5.5; Appendix E |
| Human-Computer Interaction (HCI) | User requirements, user-centred interface, navigation, responsiveness, accessibility, usability evaluation | Sections 3.4, 4.7, 5.6; Appendices A, F |
| Integrative Programming and Technologies 2 (IPT2) | Python FastAPI REST service, CRUD endpoints, OpenAPI documentation, Firestore and Firebase service integration | Sections 2.8, 3.6, 4.4; Appendices B, C |
| Advanced Database Management System (ADBMS) | Firestore data model, schema, data dictionary, transactions, indexes, security rules | Sections 3.3, 4.5, 5.4; Appendix D |
| Application Development (AppDev) | Integrated PWA, application workflows, API integration, installation and deployment | Sections 3.5, 4.2, 5.2; Appendices G, H, I |

## 1.2 Background of the Project

Class attendance is one of the basic records that a higher-education institution keeps. It supports academic policies on absences, gives instructors an early signal of disengagement, and serves as evidence in student-related decisions. At Colegio de Montalban, attendance is typically taken by calling names aloud or by passing a paper sheet around the room. Both methods consume instructional time in proportion to class size, depend on the instructor's handwriting and later encoding, and offer little protection against a classmate signing on behalf of an absent student. Consolidating weeks of paper sheets into a per-section summary is also slow and error-prone.

The stakeholders of this process are the instructors who take attendance, the students whose attendance is recorded, and the school administration that consumes attendance summaries. Mobile devices and cloud services make an alternative practical: an instructor can display a short-lived code on a projector or laptop, and each student can record their own presence with a smartphone. If the code is generated and checked by a server, expires quickly, and is accepted only from students enrolled in that class, roll call becomes shorter and proxy attendance becomes harder, while the database keeps a complete and searchable record. Delivering the student side as a web application that installs from the browser (MDN Web Docs, n.d.) removes the need to distribute and install a separate application before a student can participate.

### 1.2.1 Related Literature

**QR codes and attendance fraud.** Quick Response (QR) codes have become a common basis for low-cost attendance systems because any smartphone camera can read them. The literature also identifies their main weakness: a code that does not change can be photographed and shared with an absent classmate. Nwabuwe et al. (2023) describe this "QR code sharing" as the principal fraud route in QR attendance and counter it with dynamic codes that are regenerated every 20 seconds, combined with geofencing and device (IMEI) checks. Attendo adopts the same principle of short-lived codes — a server-generated token that expires after 30 seconds and is stored only as a hash — while leaving location verification as a recommended extension.

**Progressive web applications.** Fauzan et al. (2022) reviewed the published research on progressive web applications and identified 31 PWA practices and the challenges associated with them, most of which relate to uneven browser support for PWA features. Their review supports delivering a student check-in tool as an installable web application, which reaches every phone with a modern browser without app-store distribution, provided that the camera and installation features are tested on the browsers that students actually use (MDN Web Docs, n.d.).

**Usability measurement.** Lewis (2018) reviewed three decades of research on the System Usability Scale (SUS) and concluded that it remains the most widely used standardized questionnaire for perceived usability, with good reliability and validity and published norms for interpretation. The SUS is therefore the instrument specified for this project (Section 4.7), interpreted with the adjective ratings of Bangor et al. (2009) and the average benchmark of 68 (Sauro, 2011). Usability itself is understood as effectiveness, efficiency and satisfaction in a specified context of use (International Organization for Standardization [ISO], 2018), and the interfaces were designed against Nielsen's (1994) heuristics.

**Security and privacy.** The OWASP Top 10 (OWASP Foundation, 2021) lists broken access control as the most critical web-application risk, which is directly relevant to an attendance system in which one student must not be able to record or view another student's attendance. In the Philippines, the Data Privacy Act of 2012 (Republic Act No. 10173, 2012) requires that personal data such as names and student numbers be collected only for a declared purpose and protected against unauthorised access.

### 1.2.2 Related Studies

**Foreign studies.** Mohd Nasir et al. (2021) developed a student attendance system in Malaysia in which students' QR codes are read by a scanner connected to a LabVIEW application; the system records attendance and automatically generates a warning letter when a student is absent for two consecutive days. Nwabuwe et al. (2023) implemented a fraud-resistant attendance management solution that combines dynamic QR codes, geofencing and IMEI checking, and reported that testing prevented proxy attendance attempts and dynamic QR code fraud.

**Local studies.** Maleriado and Carreon (2019) evaluated a QR code attendance monitoring system at a national high school in Cavite with 20 teachers and 36 students; respondents rated it very highly acceptable in reliability, efficiency, accuracy and usability, and highly acceptable in security and confidentiality. David et al. (2021) studied the acceptability of a QR-based attendance monitoring system among college instructors and students and found that instructors rated it more acceptable than students did, concluding that it is a viable way of checking attendance on campus. Bondoc (2023) developed a web-based attendance monitoring system at the Nueva Ecija University of Science and Technology that uses QR codes and a GSM module to send SMS notifications to parents; developed through an iterative life cycle, it was evaluated by IT experts, a school principal, teachers and parents as conforming to the ISO/IEC 25010 software quality characteristics.

Table 1.2. Comparison of related systems and Attendo

| System | Platform | QR approach | Anti-proxy control | Evaluation reported |
| --- | --- | --- | --- | --- |
| Mohd Nasir et al. (2021) | LabVIEW desktop with QR scanner | Static code per student, read by a scanner | Supervised scanning | Prototype testing |
| Maleriado and Carreon (2019) | QR attendance checker | Static code per student | Not a design focus | Acceptability survey (n = 56) |
| David et al. (2021) | QR attendance monitoring system | QR-based | Not a design focus | Acceptability survey of instructors and students |
| Bondoc (2023) | Web system with GSM module | QR-based, with SMS to parents | SMS notification to parents | ISO/IEC 25010 evaluation |
| Nwabuwe et al. (2023) | Mobile application | Dynamic code refreshed every 20 s | Geofencing and IMEI check | Functional fraud tests |
| Attendo (this project) | Installable PWA (any phone or computer) and Android app; FastAPI; Firestore | Server-issued token, expires in 30 s, stored as a hash | Enrollment check, single record per session, token rotation | Automated, live API, security and Lighthouse tests (Chapter 4) |

### 1.2.3 Synthesis

The reviewed studies agree that QR-based attendance is faster than manual methods and is accepted by both teachers and students (Maleriado & Carreon, 2019; David et al., 2021), and that web delivery and notifications increase its usefulness (Bondoc, 2023). They also show two gaps. First, systems that rely on a static code, or on dedicated hardware such as scanners and GSM modules (Mohd Nasir et al., 2021; Bondoc, 2023), either leave the code open to sharing or add equipment costs. Second, dynamic-code systems that address sharing generally require a native mobile application (Nwabuwe et al., 2023). Attendo addresses both gaps by issuing short-lived, server-verified QR tokens that students scan with their own devices through an installable web application, without extra hardware or an app-store download. Location verification, which Nwabuwe et al. (2023) showed to be effective, is not implemented in Attendo and is identified as a recommendation (Section 6.2).

## 1.3 Statement of the Problem

**General problem.** How can Colegio de Montalban record and monitor class attendance in a way that is faster, more reliable, and more secure than manual roll calls and paper sheets?

**Specific problems.**

1. Manual roll calls and sign-in sheets consume class time and require later encoding into records.
2. Paper-based attendance can be signed by one student on behalf of another (proxy attendance).
3. Attendance records are scattered across sheets, which makes it difficult to search, correct, and summarise them per class and date.
4. Corrections to attendance are not consistently documented, so it is unclear who changed a record and when.
5. Students have no convenient way to view their own attendance history and class schedule.
6. A digital solution must protect student data and prevent unauthorised access, consistent with Republic Act No. 10173 (Data Privacy Act of 2012).

## 1.4 Project Objectives

**General objective.** To design, develop, deploy and evaluate Attendo, an integrated progressive web application for QR-based self check-in attendance monitoring at Colegio de Montalban.

**Specific objectives.**

1. To analyse the information requirements of instructors and students and model the attendance process and data flow **(IM)**.
2. To design a user-centred, responsive and accessible interface for the instructor and student portals, and evaluate it using Nielsen's ten usability heuristics and the System Usability Scale with a target mean score of at least 68 **(HCI)**.
3. To develop the instructor portal (classes, invitation codes, attendance sessions, records, corrections and Excel reports) and the student portal (registration, enrollment, camera QR check-in and attendance history) as one installable PWA **(AppDev)**.
4. To implement a FastAPI REST service with documented CRUD endpoints that integrates Firebase Authentication and Cloud Firestore **(IPT2)**.
5. To design and implement a Firestore data model with transactions and indexes that prevent duplicate enrollment and duplicate attendance and keep an audit trail of corrections **(ADBMS)**.
6. To implement and test security controls — authentication, role and ownership authorization, input validation, time-limited hashed QR tokens and protection of secrets — mapped to the OWASP Top 10 **(IAS)**.
7. To deploy the system to a cloud host and evaluate it for functionality, security, usability and performance, documenting results against a requirements traceability matrix **(all subjects)**.

## 1.5 Scope and Limitations

**Scope.** The project covers the following users, functions and platforms:

- **Users:** instructors, students, and visitors who open a class invitation link.
- **Instructor portal:** registration with email verification, Google sign-in, profile setup; class creation, editing, archiving, restoring and deletion of archived classes, each with a weekly schedule and a rotatable invitation code; attendance sessions with a QR token that the server replaces every 30 seconds; automatic marking of absent students when a session ends; corrections with history; deletion of finalized sessions; Excel export; settings and account deletion.
- **Student portal (web):** registration with student number, course, section and year level; email verification; email/password or Google sign-in with profile completion; joining a class by code or invitation link; leaving a class; camera QR check-in; class details and attendance history with totals; profile editing; installation from the browser.
- **Student Android companion application:** the student functions above plus classmates, a weekly/monthly calendar, push notification when a session starts, and account deletion.
- **Backend and data:** a FastAPI REST service with OpenAPI documentation, Firebase Authentication, Cloud Firestore with security rules and indexes, configured for deployment with the website on Vercel.

**Limitations and exclusions.**

- Check-in confirms possession of the current QR code and enrollment; it does **not** verify the student's physical location.
- Camera scanning in the student portal requires a secure (HTTPS) connection and a browser that grants camera access.
- First-time Google sign-in in the **Android** application creates a profile with an empty student number, which the Firestore rules reject; the student portal avoids this by collecting the student number first. Email/password registration is the recommended path on Android.
- The student portal does not provide push notifications, classmates or the calendar view; these remain in the Android application. Account deletion for students is available in the Android application.
- Authenticated features require an internet connection; offline support is limited to an offline page and cached public static assets.
- The system does not integrate with an existing school information system; classes are created by instructors and joined by students using codes.
- Push-notification retries require an external scheduler, which is not configured in the Vercel deployment.
- **No usability survey was conducted.** Because of time constraints, and with the faculty's approval for documentation purposes, the System Usability Scale results in Section 4.7 and Appendix F are illustrative data constructed by the proponents to demonstrate the scoring procedure. They are not findings from real participants, and no usability conclusion is drawn from them.
- The Android application's automated tests (`flutter test`) and installation on a physical phone were not executed during this documentation cycle, because Flutter was not installed on the test workstation; the Android application is therefore reported as implemented but not re-verified.
- Times in the exported Excel workbook are labelled in Coordinated Universal Time (UTC) rather than Philippine time.
- Performance was measured from one workstation and network with small samples (Section 4.8); no load testing was performed.

## 1.6 Significance of the Project

- **Instructors** spend less class time on roll calls, receive attendance that is already encoded, and can export per-section reports.
- **Students** record their own attendance in seconds from any phone or computer without installing an application, and can view their attendance history at any time.
- **Administrators** of the Institute of Computing Studies obtain consistent, searchable attendance data with documented corrections and protected personal data.
- **The institution and community** gain a reusable, low-cost cloud system that runs on no-cost hosting tiers.
- **Future developers and researchers** gain a documented reference architecture for integrating web and mobile clients with a cloud database through a secured API.

## 1.7 Definition of Terms

Table 1.3. Definition of terms

| Term | Definition (as used in this project) |
| --- | --- |
| Attendance session | A period, started and ended by an instructor, during which enrolled students may check in for one class. |
| Check-in | The student action of scanning the instructor's QR code, after which the server records the student as *Present*. |
| Finalization | The server process that runs when a session ends: it creates *Absent* records for enrolled students who did not check in and marks the session complete. |
| QR token | A random 43-character string encoded in the QR code, valid for 30 seconds and stored on the server only as a SHA-256 hash. |
| Invitation code | An eight-character code in the form `XXXX-XXXX` that a student uses to join a class. |
| Firebase ID token | A signed token issued by Firebase Authentication that proves a user's identity to the backend. |
| Progressive web application (PWA) | A website that can be installed on a device from the browser and uses a web app manifest and service worker for app-like and limited offline behaviour. |
| Student portal | The student part of the Attendo PWA (`/student.html`), used from a phone or computer browser. |
| REST API | The set of HTTP endpoints provided by the FastAPI backend. |
| OpenAPI | The machine-readable API description that FastAPI generates and displays at `/docs`. |
| Collection group query | A Firestore query across all subcollections that share a name, for example all `enrollments`. |
| Transaction | A group of database reads and writes that succeeds or fails as one unit. |
| Proxy attendance | Attendance recorded for a student who was not actually present. |
| SUS | System Usability Scale, a ten-item questionnaire that produces a usability score from 0 to 100 (Brooke, 1996). |

# CHAPTER 2 — SYSTEM ANALYSIS AND REQUIREMENTS

## 2.1 Project Description

Attendo is a QR-based self check-in attendance system delivered as a progressive web application (PWA) built with React and Vite (Meta Platforms, n.d.; Vite, n.d.; MDN Web Docs, n.d.). Instructors use the instructor portal to manage classes and attendance. Students use the student portal in the browser of a phone or computer to register, join classes, record their own attendance by scanning the instructor's QR code with the device camera, and review their attendance. An Android companion application built with Flutter (Google, n.d.-f) offers the student functions natively.

All clients use one REST API implemented in Python with FastAPI, which validates every request with Pydantic models (Ramírez, n.d.; Pydantic, n.d.). Identities are managed by Firebase Authentication, and the API verifies each user's ID token with the Firebase Admin SDK (Google, n.d.-a). Application data is stored in Google Cloud Firestore, a document database that supports transactions, collection-group indexes and security rules (Google, n.d.-c, n.d.-d, n.d.-e). An optional push notification alerts Android users when attendance starts, delivered through Firebase Cloud Messaging (Google, n.d.-b). The website and the API are configured as one Vercel project, which serves the static PWA and runs the API as a Python serverless function (Vercel, n.d.).

During an attendance session the server issues a QR token that is valid for 30 seconds. The token is a cryptographically secure random value generated with Python's `secrets` module (Python Software Foundation, n.d.) and is stored only as a hash. A check-in is accepted only for an enrolled student, only once per session, and only while the token is current. When the instructor ends the session, absent students are recorded automatically. Corrections are kept in an audit history, and reports can be exported to Excel. These functions address the problems in Section 1.3: roll-call time (problem 1), proxy attendance (problem 2), scattered and uncorrected records (problems 3 and 4), student visibility (problem 5) and data protection (problem 6).

The security design follows the OWASP Top 10 (OWASP Foundation, 2021) and the Data Privacy Act of 2012 (Republic Act No. 10173, 2012). The interfaces follow Nielsen's (1994) usability heuristics; usability is understood in the sense of ISO 9241-11 as effectiveness, efficiency and satisfaction in a specified context of use (International Organization for Standardization [ISO], 2018).

## 2.2 Stakeholder and User Identification

Table 2.1. Stakeholders, roles and access levels

| Stakeholder / role | Responsibilities in Attendo | Access level | Needs |
| --- | --- | --- | --- |
| Instructor (instructor portal) | Creates and manages classes and schedules; shares invitation codes; starts and ends attendance sessions; displays the QR code; reviews, corrects and exports attendance | Authenticated, verified email, `role = instructor`; full access only to classes whose `instructorId` matches the account | Fast roll call, reliable records, easy correction with accountability, per-section reports |
| Student (student portal or Android application) | Registers with email/password and student number; joins classes by code or link; scans the QR code to check in; views classes and attendance history; edits profile | Authenticated, verified email, `role = student`; may read only classes they are enrolled in and only their own attendance records | Quick self check-in from any device, clear feedback, visibility of own attendance |
| System administrator (group or ICS IT staff) | Configures the Firebase project, environment variables and secrets; deploys the Vercel project, rules and indexes; monitors `/health`, `/firebase-check` and logs | Firebase Console and Vercel dashboard; holds the service-account key; no application login role | Secure configuration, observable service, repeatable deployment |
| Visitor (public invitation page) | Opens a `/join/<code>` link before signing in | Unauthenticated; receives only the class name, section, subject and instructor name | Confirmation that the invitation is valid and a way to join on the web |
| School administration (indirect) | Consumes exported attendance reports | No direct system access | Consistent, auditable attendance data that protects student privacy |

## 2.3 Functional Requirements

Table 2.2. Functional requirements

| ID | Requirement | Module |
| --- | --- | --- |
| FR-01 | The system shall let an instructor register with email/password under a strong-password policy and require email verification. | Instructor Authentication |
| FR-02 | The system shall let an instructor sign in with email/password or Google. | Instructor Authentication |
| FR-03 | The system shall require first-time instructors to complete a profile before using the dashboard. | Instructor Profile |
| FR-04 | The system shall let an instructor change their display name. | Settings |
| FR-05 | The system shall let an instructor create a class with name, section, room, weekly schedule, colour and a unique invitation code. | Class Management |
| FR-06 | The system shall let an instructor edit a class. | Class Management |
| FR-07 | The system shall let an instructor archive and restore a class. | Class Management |
| FR-08 | The system shall permanently delete only archived classes, after confirmation. | Class Management |
| FR-09 | The system shall show a class invitation link and code and allow rotating the code. | Invitation and Enrollment |
| FR-10 | The system shall provide a public `/join/<code>` page that shows only share-safe class details and a link to join on the web. | Invitation and Enrollment |
| FR-11 | The system shall list the students enrolled in a class. | Invitation and Enrollment |
| FR-12 | The system shall let an instructor start one attendance session per class at a time. | Attendance Session |
| FR-13 | The system shall display a QR token that refreshes every 30 seconds with a visible countdown. | Attendance Session |
| FR-14 | The system shall end a session and automatically record enrolled students without a check-in as Absent. | Attendance Session |
| FR-15 | The system shall show an attendance sheet with search and status filters. | Records and Reports |
| FR-16 | The system shall keep an attendance log of finalized sessions and allow corrections with an audit trail. | Records and Reports |
| FR-17 | The system shall export attendance reports to Excel (XLSX). | Records and Reports |
| FR-18 | The system shall delete only finalized attendance sessions. | Records and Reports |
| FR-19 | The system shall let a student register from the student portal or Android application with email/password, student number (`NN-NNNNN`), course, section and year level, and verify their email. | Student Authentication |
| FR-20 | The system shall let a student edit their profile. | Student Profile |
| FR-21 | The system shall let a student preview and join a class by code or invitation link, and leave a class after confirmation. | Student Enrollment |
| FR-22 | The system shall let an enrolled student check in by scanning the instructor's QR code with the camera of a phone or computer. | Student Check-In |
| FR-23 | The system shall show a student their classes, class details and attendance history with Present/Absent totals. | Student Records |
| FR-24 | The system shall notify opted-in Android users when a session starts. | Notifications |
| FR-25 | The system shall let users delete their account while keeping anonymised attendance history. | Account Management |
| FR-26 | The system shall let instructors and students install their portal from the browser as a PWA. | PWA |

## 2.4 Non-Functional Requirements

Table 2.3. Non-functional requirements

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-01 | Security — authentication | Every non-public API route shall require a valid, unrevoked Firebase ID token from an account with a verified email. |
| NFR-02 | Security — authorization | Role (instructor/student) and resource ownership or enrollment shall be enforced on the server for every request. |
| NFR-03 | Security — validation and data protection | All inputs shall be validated on the client and the server, and unknown fields rejected; QR tokens shall be stored only as hashes; secrets shall be loaded from environment variables and never committed; traffic shall use HTTPS; only minimum personal data shall be exposed (RA 10173). |
| NFR-04 | Reliability | Multi-document changes shall be transactional; duplicate enrollment and attendance shall be impossible; session finalization shall be safely repeatable after a failure. |
| NFR-05 | Usability | The interfaces shall apply Nielsen's ten heuristics, with a target mean SUS score of at least 68. |
| NFR-06 | Performance | API calls shall time out after 15 seconds with a retry path; the QR code shall refresh every 30 seconds; API response times shall be measured during live testing. |
| NFR-07 | Compatibility | The portals shall work in current Chromium-based browsers and Safari at 375–390, 768 and 1440 px widths and be installable as PWAs with an offline fallback page; the Android application shall run on Android. |
| NFR-08 | Accessibility | Interfaces shall provide labelled controls, announced status and error messages (live regions), keyboard access with visible focus, readable colour contrast, and touch targets of at least 44 px for primary student actions. |
| NFR-09 | Maintainability | Configuration shall come from environment variables documented in `.env.example`; the API shall publish OpenAPI documentation; automated tests shall cover the backend and client logic and run with `npm test` and `pytest`. |
| NFR-10 | Scalability | The API shall be stateless, so serverless instances can scale with demand, and all queries shall be served by Firestore indexes declared in `firestore.indexes.json`. |

## 2.5 Use Case Diagram

Figure 2.1 shows the actors and the use cases that the deployed system supports. The student use cases are available in both the student portal and the Android application unless noted in Section 1.5.

```mermaid
flowchart LR
    INS((Instructor))
    STU((Student))
    PUB((Visitor))
    ADM((Administrator))
    subgraph Attendo
        UC1[Register, sign in, verify email]
        UC2[Complete or edit profile]
        UC3[Manage classes: create, edit, archive, restore, delete]
        UC4[Share or rotate invitation code]
        UC5[Start attendance session]
        UC6[Display 30-second QR code]
        UC7[End session and finalize absences]
        UC8[View attendance sheet and log]
        UC9[Correct attendance record]
        UC10[Export XLSX report]
        UC11[Preview and join or leave class]
        UC12[Scan QR to check in]
        UC13[View classes and attendance history]
        UC14[Install portal as PWA]
        UC15[Delete account]
        UC16[View public invitation page]
        UC17[Deploy and monitor service]
    end
    INS --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC8 & UC9 & UC10 & UC14 & UC15
    STU --- UC1 & UC2 & UC11 & UC12 & UC13 & UC14 & UC15
    PUB --- UC16
    ADM --- UC17
```

Figure 2.1. Use case diagram of Attendo

## 2.6 Use Case Descriptions

Tables 2.4 to 2.8 describe the five most important use cases.

Table 2.4. Use case description — UC-01 Instructor Authentication

| Item | Description |
| --- | --- |
| Actor | Instructor |
| Preconditions | The instructor has an email account; the website can reach Firebase Authentication and the API. |
| Trigger | The instructor opens the Attendo instructor portal. |
| Main flow | 1. The instructor chooses Create an account and enters a full name, email and password. 2. The website checks the password against the policy (12+ characters, upper and lower case, number, symbol, no common words or sequences). 3. Firebase creates the account and sends a verification email. 4. The instructor verifies the email and signs in. 5. The website calls `POST /instructor/profile`; on first use the API returns 404, and the Review Information page asks for the full name. 6. The API creates the instructor profile, and the dashboard opens. |
| Alternate flows | A1. Google sign-in replaces steps 1–4. A2. Weak password: the checklist shows unmet rules and submission is blocked. A3. Unverified email: the verification screen is shown and the API returns 403. A4. The account already has a student profile: the API returns 403. |
| Postconditions | `users/{uid}` exists with `role = instructor`; the instructor is signed in. |

Table 2.5. Use case description — UC-02 Student Registration and Class Enrollment

| Item | Description |
| --- | --- |
| Actor | Student |
| Preconditions | The student has an email account and a class code or invitation link from the instructor. |
| Trigger | The student opens the student portal (`/student.html`) or an invitation link and chooses Join on the web. |
| Main flow | 1. The student chooses Create a student account and enters full name, student number, course, section, year level, email and password. 2. The portal validates every field (student number `NN-NNNNN`, password policy) and shows all errors at once. 3. Firebase creates the account; the portal creates `users/{uid}` with `role = student` inside a Firestore transaction permitted by the security rules, and sends a verification email. 4. The student verifies the email and chooses I've verified my email. 5. The student enters the class code (or the code is pre-filled from the invitation link) and chooses Find class; the portal calls `POST /student/enrollments/preview` and shows the class. 6. The student chooses Join this class; the API creates the enrollment in a transaction. |
| Alternate flows | A1. Invalid field: inline message, nothing sent. A2. Email already used: message to sign in instead. A3. Google sign-in: the portal asks for the student profile before creating it. A4. Unknown code: 404 message. A5. Already enrolled or archived class: 409 message. A6. Instructor account opens the student portal: the portal explains that the account is an instructor account. |
| Postconditions | The student profile exists; `classes/{id}/enrollments/{studentUid}` exists and the class appears in the student's list. |

Table 2.6. Use case description — UC-03 Start QR Attendance Session

| Item | Description |
| --- | --- |
| Actor | Instructor |
| Preconditions | An owned, non-archived class with no active or finalizing session. |
| Trigger | The instructor chooses Start attendance. |
| Main flow | 1. The website sends `POST …/attendance-sessions`. 2. In one transaction the API creates the session (`active`, `not_started`), sets `activeAttendanceSessionId` on the class, and writes a notification outbox event. 3. The API attempts push delivery to opted-in Android users. 4. The website requests `POST …/{session}/qr-token`; the API stores the SHA-256 hash with an expiry 30 seconds ahead and returns the token. 5. The website displays the QR code and a countdown and requests a new token every 30 seconds, which invalidates the previous one. |
| Alternate flows | A1. Archived class or session already active: 409. A2. An enrolled account is being deleted: 409. A3. Push delivery fails: the session still starts, and the outbox keeps the event for retry. |
| Postconditions | One active session exists; exactly one QR token is valid at any moment. |

Table 2.7. Use case description — UC-04 Student Self Check-In

| Item | Description |
| --- | --- |
| Actor | Student |
| Preconditions | The student is signed in with a verified account, is enrolled in the class, and the class has an active session; the device has a camera and the page is served over HTTPS. |
| Trigger | The student opens the class and chooses Scan attendance QR code. |
| Main flow | 1. The portal asks for camera permission and reads QR codes from the video stream (native `BarcodeDetector` where available, otherwise the jsQR library). 2. The portal checks the scanned value against `^[A-Za-z0-9_-]{43}$`. 3. The portal sends `POST /student/attendance/check-in` with the token and the selected class ID. 4. In one transaction the API verifies the token hash and expiry by server time, the active session, the class match, enrollment, and that no record exists yet. 5. The API creates `records/{studentUid}` with status `Present`. 6. The portal shows the recorded status and time. |
| Alternate flows | A1. Camera blocked or missing: a message explains how to allow it. A2. Non-Attendo QR code: rejected with no request sent. A3. Expired or replaced token: 401, and the student scans again. A4. Code from another class: 409. A5. Not enrolled: 403. A6. Already recorded: 409 "already recorded". A7. Session ended: 409. |
| Postconditions | Exactly one `Present` record exists for the student in that session. |

Table 2.8. Use case description — UC-05 Finalize, Correct Attendance and Export XLSX

| Item | Description |
| --- | --- |
| Actor | Instructor |
| Preconditions | An owned active session (to finalize) or a finalized session (to correct or export). |
| Trigger | The instructor chooses End attendance, opens the Attendance Log, or chooses Export to Excel. |
| Main flow | 1. `POST …/end` marks the session ended and deletes the QR token lookup. 2. For each enrolled student without a record, the API creates an `Absent` record in its own transaction. 3. The session is marked `complete`, and the class's active pointer is cleared. 4. In the Attendance Log the instructor selects a record and a new status; the website sends `PATCH …/records/{id}` with `expectedStatus` and `status`. 5. The API updates the record (keeping `originalStatus`, `correctedBy` and `correctedAt`) and appends a `correctionHistory` entry. 6. The instructor exports selected classes and dates to an XLSX workbook with one worksheet per section. |
| Alternate flows | A1. Finalization interrupted: calling End again resumes it without duplicating records. A2. Correction on an unfinalized session: 409. A3. Stale `expectedStatus`: 409 "Reload it before correcting". A4. No class selected for export: validation message. |
| Postconditions | Every enrolled student has exactly one Present or Absent record; corrections are auditable; a report file is downloaded. |

## 2.7 System Process Flowchart

Figure 2.2 shows the attendance workflow and its decision points, from class creation to the exported report **(IM)**.

```mermaid
flowchart TD
    A([Start]) --> B[Instructor signs in]
    B --> C{Class exists?}
    C -- No --> D[Create class and share invitation code]
    D --> E[Students register and join in the student portal or app]
    C -- Yes --> F[Start attendance session]
    E --> F
    F --> G[Server issues QR token with 30-second expiry]
    G --> H[Website displays QR code and countdown]
    H --> I[Student scans QR code with phone or computer camera]
    I --> J{Token current and unexpired, session active,<br/>class matches, student enrolled, no record yet?}
    J -- No --> K[Show specific error; student may scan again]
    K --> I
    J -- Yes --> L[Record Present]
    H --> M{30 seconds elapsed?}
    M -- Yes --> G
    M -- No --> N{Instructor ends session?}
    L --> N
    N -- No --> H
    N -- Yes --> O[Invalidate token; create Absent records for enrolled students without a record]
    O --> P[Session finalized; appears in Attendance Log]
    P --> Q{Correction needed?}
    Q -- Yes --> R[Correct record and save correction history]
    Q -- No --> S[Export XLSX report]
    R --> S
    S --> T([End])
```

Figure 2.2. System process flowchart of an attendance session

## 2.8 System Architecture

Figure 2.3 shows the deployed architecture: the PWA frontend, the FastAPI service, the authentication mechanism, Firestore and the external Firebase services.

```mermaid
flowchart TB
    subgraph Vercel["Vercel project (HTTPS)"]
        WEB["Attendo PWA (static)<br/>Instructor portal + Student portal<br/>React 19 + Vite 6, service worker"]
        API["FastAPI REST service at /api<br/>Python serverless function<br/>Pydantic validation, role and ownership checks"]
    end
    APP["Student Android companion app<br/>Flutter"]
    subgraph Firebase["Google Firebase"]
        AUTH["Firebase Authentication"]
        FS[("Cloud Firestore")]
        FCM["Firebase Cloud Messaging"]
    end
    WEB -- "1 sign-in / ID token" --> AUTH
    APP -- "1 sign-in / ID token" --> AUTH
    WEB -- "2 REST + Bearer ID token" --> API
    APP -- "2 REST + Bearer ID token" --> API
    WEB -. "create/read own student profile only (rules)" .-> FS
    APP -. "create/read own student profile only (rules)" .-> FS
    API -- "3 verify token (Admin SDK)" --> AUTH
    API -- "4 read/write in transactions (Admin SDK)" --> FS
    API -- "5 session-start push" --> FCM
    FCM -- "6 notification" --> APP
```

Figure 2.3. System architecture and data flow of Attendo

Data flows in the numbered order. (1) Each client signs in with Firebase Authentication and receives an ID token. (2) The client calls the FastAPI service over HTTPS with that token in the `Authorization` header; because the website and the API share the same Vercel origin, browser requests do not cross origins. (3) The service verifies the token with the Admin SDK. (4) It reads and writes Firestore inside transactions. (5–6) When a session starts, it sends a push message through Firebase Cloud Messaging to Android devices **(IPT2)**. The only direct database access by clients is creating and reading the user's own student profile, which the Firestore security rules restrict.

## 2.9 Requirements Traceability Matrix

Table 2.9 maps each requirement to the module that implements it and the test cases that verify it. Status values reflect the observed results reported in Chapter 4; "live" means verified on the production deployment on 8 December 2026.

Table 2.9. Requirements traceability matrix

| Requirement ID | Requirement | System Module | Test Case ID | Status |
| --- | --- | --- | --- | --- |
| FR-01 | Instructor registration with password policy and email verification | `AuthPage.jsx`, `passwordValidation.js` | TC-FE-01, TC-SEC-02 | Passed (live, TC-FE-01) |
| FR-02 | Instructor sign-in (email/Google) | `AuthPage.jsx`, `googleSignInFlow.js` | TC-FE-03 | Passed (automated); live sign-in observed |
| FR-03 | Instructor profile completion | `POST /instructor/profile` | TC-API-02 | Passed (live, profile persisted) |
| FR-04 | Display name update | `PATCH /instructor/profile` | TC-API-03 | Passed (automated) |
| FR-05 | Create class with unique code | `POST /instructor/classes` | TC-API-04, TC-DB-01 | Passed (automated and live) |
| FR-06 | Edit class | `PATCH /instructor/classes/{id}` | TC-API-05 | Passed (automated and live) |
| FR-07 | Archive/restore class | `PATCH` (`archived`) | TC-API-06 | Passed (automated and live) |
| FR-08 | Delete archived class | `DELETE /instructor/classes/{id}` | TC-API-07 | Passed (automated and live) |
| FR-09 | Invitation link and code rotation | `…/invitation`, `…/invitation/rotate` | TC-API-08 | Passed (automated and live) |
| FR-10 | Public invitation page with web join | Public preview endpoint, `PublicInvitationPage.jsx` | TC-API-09, TC-FE-07 | Passed (automated and live) |
| FR-11 | List enrolled students | `GET …/enrollments` | TC-API-10 | Passed (live) |
| FR-12 | Start one session per class | `POST …/attendance-sessions` | TC-API-11, TC-DB-03 | Passed (automated and live) |
| FR-13 | 30-second QR token with countdown | `POST …/qr-token`, `attendance.js` | TC-API-12, TC-FE-04, TC-PERF-02 | Passed (automated and live) |
| FR-14 | End session and auto-mark Absent | `POST …/end` | TC-API-14, TC-DB-05 | Passed (automated and live) |
| FR-15 | Attendance sheet search and filters | `AttendanceSheetPage.jsx` | TC-FE-05 | Passed (live) |
| FR-16 | Attendance log and audited correction | `PATCH …/records/{id}`, `AttendanceLogPage.jsx` | TC-API-15, TC-DB-06, TC-FE-06 | Passed (automated and live) |
| FR-17 | XLSX export | `exportXlsx.js`, `attendance.js` | TC-FE-08 | Passed (automated and live) |
| FR-18 | Delete finalized session | `DELETE …/attendance-sessions/{id}` | TC-API-16 | Passed (automated) |
| FR-19 | Student registration and verification | `StudentApp.jsx`, `studentValidation.js`, `firestore.rules`, Android `student_auth_service.dart` | TC-FE-09, TC-FE-14, TC-DB-08 | Validation passed (live); Android registration not re-tested |
| FR-20 | Student profile edit | `PUT /student/profile`, `StudentApp.jsx` | TC-API-17 | Passed (automated) |
| FR-21 | Join/leave class | Enrollment endpoints, `StudentApp.jsx` | TC-API-18, TC-API-19, TC-DB-02, TC-FE-15 | Passed (automated and live) |
| FR-22 | Camera QR self check-in | `POST /student/attendance/check-in`, `QrScanner.jsx`, Android `qr_scanner_screen.dart` | TC-API-13, TC-SEC-06, TC-SEC-07, TC-DB-04, TC-FE-16 | Passed (automated and live, simulated camera); physical phone not tested |
| FR-23 | Student classes and attendance history | Student class endpoints, `StudentApp.jsx` | TC-API-20, TC-FE-10, TC-FE-15 | Passed (automated and live) |
| FR-24 | Session-start push notification (Android) | Push endpoints, `notifications.py` | TC-API-21 | Passed (automated) |
| FR-25 | Account deletion with anonymised history | `DELETE /account` | TC-API-22, TC-SEC-11 | Passed (automated) |
| FR-26 | Installable instructor and student PWAs | `manifest.webmanifest`, `student.webmanifest`, `service-worker.js` | TC-PERF-03, TC-PERF-04 | Installability verified on production; physical-phone install not tested |
| NFR-01 | Authentication on protected routes | `_verified_firebase_identity` | TC-SEC-01, TC-SEC-02 | Passed (automated and live) |
| NFR-02 | Server-side authorization | `require_*`, `_require_owned_*` | TC-SEC-03, TC-SEC-04 | Passed (automated and live) |
| NFR-03 | Validation and data protection | Pydantic models, `studentValidation.js`, token hashing, environment variables, `vercel.json` headers | TC-SEC-05, TC-SEC-06, TC-SEC-08, TC-FE-14, TC-API-23 | Passed (automated, live and Postman) |
| NFR-04 | Reliability and integrity | Firestore transactions | TC-DB-01 to TC-DB-07, TC-API-14 | Passed (automated and live) |
| NFR-05 | Usability (SUS ≥ 68) | Both portals | Usability test, SUS | Not evaluated: SUS survey not conducted (illustrative scoring only) |
| NFR-06 | Performance | `api.js` and `studentApi.js` timeouts, QR interval | TC-PERF-01, TC-PERF-02, TC-PERF-05 | Passed (QR interval); response times measured |
| NFR-07 | Compatibility and PWA | Layouts, manifests, service worker | TC-FE-12, TC-PERF-03, TC-PERF-04 | Passed at 390, 768 and 1440 px in Chrome; Safari and Android not tested |
| NFR-08 | Accessibility | Labels, live regions, skip links, focus | TC-PERF-05 (Lighthouse accessibility) | Passed (Lighthouse accessibility 100) |
| NFR-09 | Maintainability | `.env.example`, OpenAPI, `npm test`, `pytest` | Tables 4.3, 4.5 | Passed (116 backend, 49 web tests) |
| NFR-10 | Scalability | Stateless serverless API, `firestore.indexes.json` | TC-DB-09 | Passed (indexes deployed and listed) |
