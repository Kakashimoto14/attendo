# Attendo Project Rules

## 1. General Project Instructions
- This is the Attendo Student Attendance Monitoring System for Colegio de Montalban.
- The project contains an instructor website, a Flutter student Android app, and a shared Python FastAPI backend.
- Inspect the existing project structure and implementation before making changes.
- Reuse existing components, functions, API clients, models, and coding patterns whenever possible.

## 2. Preserve Existing Design
- Do not redesign, rebuild, or replace the existing applications.
- Do not change the existing frameworks, architecture, or technology stack.
- Preserve existing colors, typography, layouts, spacing, navigation, components, and functionality.
- Only make design changes explicitly requested by the user.
- Make responsive adjustments only when necessary to support different screen sizes.
- Do not modify unrelated screens or components.

## 3. Minimal Changes
- Make the smallest necessary changes to complete the requested task.
- Inspect relevant files before editing.
- Avoid unnecessary dependencies and duplicate implementations.
- Do not delete existing functionality unless explicitly requested.
- Do not overwrite existing work without understanding its purpose.

## 4. Backend and Firebase
- The instructor website and Flutter student app use the same FastAPI backend and Firebase project.
- Preserve existing Firebase Authentication, role validation, API authentication, and Firestore data structures.
- Do not weaken security rules or bypass backend authorization.
- Never expose API secrets, service account credentials, or environment variables.
- Do not modify backend functionality unless the user explicitly requests it or the task requires it.

## 5. Student App
- Preserve existing Flutter navigation, class enrollment, class details, calendar, and attendance functionality.
- Reuse the existing authenticated API client.
- Do not fabricate attendance records or bypass server-side attendance validation.
- Preserve the existing student app interface unless a specific change is requested.

## 6. Instructor Website
- Preserve the existing dashboard, sidebar, topbar, class cards, class management, attendance pages, and authentication flow.
- Keep existing class management and attendance behavior intact.
- Maintain consistent styling across existing pages.

## 7. Cross-Application Usability Standard
- Apply Jakob Nielsen's 10 Usability Heuristics as a required design and development standard for both the instructor website and student Flutter app.
- Visibility of system status: provide clear loading, success, empty, and error states.
- Match between the system and the real world: use familiar language, formats, and concepts.
- User control and freedom: support predictable navigation, cancellation, and recovery.
- Consistency and standards: keep controls, calendars, forms, buttons, icons, and navigation consistent across the applications.
- Error prevention: validate inputs, show constraints, and confirm destructive actions before they occur.
- Recognition rather than recall: keep labels, context, defaults, and available choices visible.
- Flexibility and efficiency of use: make common actions direct and support efficient workflows without unnecessary steps.
- Aesthetic and minimalist design: keep interfaces focused, readable, and free of unnecessary elements.
- Help users recognize, diagnose, and recover from errors: give clear, actionable messages and retry paths where appropriate.
- Help and documentation: provide concise guidance where users need help completing a task.
- Maintain accessible contrast and text sizes, responsive layouts, and touch-friendly controls when applying these principles.
- Apply these principles when creating, modifying, or reviewing any interface or user interaction, while preserving the existing Attendo design and architecture.

## 8. Testing and Verification
- After implementation, run relevant tests and checks.
- For the website, run the production build.
- For Flutter, run relevant tests and flutter analyze.
- For backend changes, run relevant tests and Python syntax checks.
- Fix regressions caused by the requested changes.
- Report modified files, implementation details, test results, and remaining issues.

## 9. Working Procedure
- For complex tasks, inspect and explain the implementation plan before editing.
- Work on one requested task at a time.
- Ask for clarification when requirements are unclear.
- Do not make unrelated improvements or changes without permission.
- Summarize completed work and verification results when finished.
