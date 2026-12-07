import { useCallback, useEffect, useState } from 'react';
import { auth } from '../../assets/js/firebase.js';
import {
  createInstructorClass,
  deleteInstructorClass,
  requestInstructorClasses,
  rotateInstructorClassInvitation,
  updateInstructorClass
} from '../services/api.js';

const classesByInstructor = new Map();

async function getInstructorIdToken() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in to manage your classes.');
  }
  return user.getIdToken();
}

function getErrorMessage(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

export function useClasses() {
  const instructorUid = auth.currentUser?.uid || '';
  const cachedClasses = classesByInstructor.get(instructorUid);
  const [classes, setClasses] = useState(() => cachedClasses || []);
  const [classesOwnerUid, setClassesOwnerUid] = useState(instructorUid);
  const [isLoading, setIsLoading] = useState(() => !cachedClasses);
  const [error, setError] = useState('');

  const refreshClasses = useCallback(async (showLoading = false) => {
    const requestOwnerUid = auth.currentUser?.uid || '';
    if (showLoading) setIsLoading(true);
    setError('');
    try {
      const idToken = await getInstructorIdToken();
      const savedClasses = await requestInstructorClasses(idToken);
      classesByInstructor.set(requestOwnerUid, savedClasses);
      if (auth.currentUser?.uid === requestOwnerUid) {
        setClasses(savedClasses);
        setClassesOwnerUid(requestOwnerUid);
      }
      return true;
    } catch (loadError) {
      if (auth.currentUser?.uid === requestOwnerUid) {
        setError(getErrorMessage(loadError, 'Unable to load your classes.'));
      }
      return false;
    } finally {
      if (showLoading && auth.currentUser?.uid === requestOwnerUid) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (classesOwnerUid !== instructorUid) {
      const nextClasses = classesByInstructor.get(instructorUid);
      setClasses(nextClasses || []);
      setClassesOwnerUid(instructorUid);
      setIsLoading(!nextClasses);
      setError('');
    }
    refreshClasses(!classesByInstructor.has(auth.currentUser?.uid || ''));
  }, [refreshClasses, instructorUid]);

  const createClass = useCallback(async classData => {
    setError('');
    try {
      const idToken = await getInstructorIdToken();
      const createdClass = await createInstructorClass(idToken, {
        name: classData.name,
        section: classData.section,
        room: classData.room,
        schedule: classData.schedule,
        color: classData.color,
        code: classData.code,
        archived: classData.archived
      });
      setClasses(current => [...current, createdClass]);
      await refreshClasses();
      return createdClass;
    } catch (createError) {
      setError(getErrorMessage(createError, 'Unable to create the class.'));
      throw createError;
    }
  }, [refreshClasses]);

  const updateClass = useCallback(async (classId, changes) => {
    setError('');
    try {
      const idToken = await getInstructorIdToken();
      const updatedClass = await updateInstructorClass(idToken, classId, changes);
      setClasses(current => current.map(item => (
        item.id === classId ? { ...item, ...updatedClass } : item
      )));
      await refreshClasses();
      return updatedClass;
    } catch (updateError) {
      setError(getErrorMessage(updateError, 'Unable to update the class.'));
      throw updateError;
    }
  }, [refreshClasses]);

  const resetClassCode = useCallback(async classId => {
    const instructorUid = auth.currentUser?.uid || '';
    const idToken = await getInstructorIdToken();
    const rotatedInvitation = await rotateInstructorClassInvitation(idToken, classId);
    const updatedClasses = (classesByInstructor.get(instructorUid) || []).map(item => (
      item.id === classId ? { ...item, code: rotatedInvitation.code } : item
    ));
    classesByInstructor.set(instructorUid, updatedClasses);
    if (auth.currentUser?.uid === instructorUid) setClasses(updatedClasses);
    return rotatedInvitation;
  }, []);

  const deleteClass = useCallback(async classId => {
    setError('');
    try {
      const idToken = await getInstructorIdToken();
      await deleteInstructorClass(idToken, classId);
      setClasses(current => current.filter(item => item.id !== classId));
      await refreshClasses();
      return true;
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete the class.'));
      throw deleteError;
    }
  }, [refreshClasses]);

  return {
    classes: classesOwnerUid === instructorUid ? classes : cachedClasses || [],
    isLoading,
    error,
    refreshClasses,
    createClass,
    updateClass,
    resetClassCode,
    deleteClass
  };
}
