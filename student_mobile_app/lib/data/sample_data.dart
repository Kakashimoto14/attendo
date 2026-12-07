import 'package:flutter/material.dart';

import '../models/class_record.dart';

const sampleClasses = <ClassRecord>[
  ClassRecord(
    id: 'im3a',
    name: 'Information Management',
    section: 'BSIT 3-A',
    subject: 'IM 301',
    instructor: 'Prof. Maria Santos',
    schedule: [
      ClassMeeting(day: 'Monday', start: '08:00', end: '09:30'),
      ClassMeeting(day: 'Wednesday', start: '08:00', end: '09:30'),
    ],
    code: 'IM3A-2026',
    room: 'Room 204',
    color: Color(0xFF433878),
    classmates: [
      'Alyssa Mendoza',
      'Benjamin Garcia',
      'Camille Dela Cruz',
      'Diego Flores',
      'Ella Navarro',
    ],
  ),
  ClassRecord(
    id: 'net3b',
    name: 'Networking 1',
    section: 'BSIT 3-B',
    subject: 'NET 302',
    instructor: 'Mr. Daniel Cruz',
    schedule: [
      ClassMeeting(day: 'Tuesday', start: '10:00', end: '11:30'),
      ClassMeeting(day: 'Thursday', start: '10:00', end: '11:30'),
    ],
    code: 'NET3B-2026',
    room: 'Laboratory 2',
    color: Color(0xFF264D44),
    classmates: [
      'Alyssa Mendoza',
      'Benjamin Garcia',
      'Camille Dela Cruz',
      'Diego Flores',
      'Ella Navarro',
    ],
  ),
  ClassRecord(
    id: 'db3a',
    name: 'Database Systems',
    section: 'BSIT 3-A',
    subject: 'DB 303',
    instructor: 'Ms. Angela Reyes',
    schedule: [
      ClassMeeting(day: 'Friday', start: '13:00', end: '14:00'),
    ],
    code: 'DB3A-2026',
    classmates: [
      'Alyssa Mendoza',
      'Benjamin Garcia',
      'Camille Dela Cruz',
      'Diego Flores',
      'Ella Navarro',
    ],
    archived: true,
  ),
];

const sampleJoinableClasses = <ClassRecord>[
  ...sampleClasses,
  ClassRecord(
    id: 'math3c',
    name: 'Applied Mathematics',
    section: 'BSIT 3-C',
    subject: 'MATH 305',
    instructor: 'Dr. Sofia Lim',
    schedule: [
      ClassMeeting(day: 'Monday', start: '14:00', end: '15:00'),
      ClassMeeting(day: 'Thursday', start: '14:00', end: '15:00'),
    ],
    code: 'MATH3C-2026',
    classmates: ['Noah Bautista', 'Mia Ramos', 'Lucas Torres'],
  ),
];

const sampleAttendance = <AttendanceRecord>[
  AttendanceRecord(
      date: 'Monday, October 26',
      className: 'Information Management',
      status: 'Present',
      time: '8:02 AM',
      classId: 'im3a'),
  AttendanceRecord(
      date: 'Wednesday, October 28',
      className: 'Information Management',
      status: 'Present',
      time: '8:01 AM',
      classId: 'im3a'),
  AttendanceRecord(
      date: 'Monday, November 2',
      className: 'Information Management',
      status: 'Absent',
      time: 'Not recorded',
      classId: 'im3a'),
  AttendanceRecord(
      date: 'Wednesday, November 4',
      className: 'Information Management',
      status: 'Present',
      time: '8:05 AM',
      classId: 'im3a'),
];
