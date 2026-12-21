export interface TeacherAssignedClass {
  id: string;
  name: string;
  section: string;
  label: string;
  is_class_teacher: boolean;
}

export interface TeacherLectureItem {
  id: string;
  period_id: string;
  period_number: number;
  period_name: string;
  start_time: string;
  end_time: string;
  day_of_week: number;
  class_id: string;
  class_label: string;
  subject_id: string | null;
  subject_name: string;
  room_no: string | null;
  isProxy: boolean;
}

export interface TeacherNoticeItem {
  id: string;
  title: string;
  body: string;
  audience: string;
  class_id: string | null;
  class_label: string | null;
  priority: string;
  is_pinned: boolean;
  created_at: string;
}

export interface TeacherHomeResponse {
  date: string;
  dayOfWeek: number;
  isSunday: boolean;
  teacherProfile: {
    id: string;
    emp_code: string;
    full_name: string;
    designation: string;
    specialization: string | null;
    phone: string;
    photo_url: string | null;
    isClassTeacher: boolean;
    assignedClassesSummary: string;
  };
  assignedClasses: TeacherAssignedClass[];
  snapshot: {
    assignedClassesCount: number;
    myStudentsCount: number;
    todayLecturesCount: number;
    weeklyPeriodsCount: number;
    activePlansCount: number;
    noticesCount: number;
  };
  todayLectures: TeacherLectureItem[];
  weeklyTimetable: TeacherLectureItem[];
  recentNotices: TeacherNoticeItem[];
}
