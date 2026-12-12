import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '../../lib/supabase';
import { Edit2, X, Check } from 'lucide-react';
import PhoneNumberInput from '../common/PhoneNumberInput';
import { validateAndNormalizeMobileNumber, normalizePhoneForDisplay } from '../../utils/phoneUtils';
import { normalizeEmailAddress } from '../../utils/emailUtils';

const PersonalInformation = ({ profile, user, onProfileUpdate }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    phone: '',
  });

  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (profile || user) {
      const storedPhone = profile?.phone || user?.user_metadata?.phone || '';
      const cleanedDisplay = normalizePhoneForDisplay(storedPhone);
      setFormData({
        firstName: profile?.first_name || user?.user_metadata?.first_name || '',
        lastName: profile?.last_name || user?.user_metadata?.last_name || '',
        phone: cleanedDisplay === '—' ? '' : cleanedDisplay,
      });
    }
  }, [profile, user]);

  const handleCancel = () => {
    const storedPhone = profile?.phone || user?.user_metadata?.phone || '';
    const cleanedDisplay = normalizePhoneForDisplay(storedPhone);
    setFormData({
      firstName: profile?.first_name || user?.user_metadata?.first_name || '',
      lastName: profile?.last_name || user?.user_metadata?.last_name || '',
      phone: cleanedDisplay === '—' ? '' : cleanedDisplay,
    });
    setErrors({});
    setIsEditing(false);
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.firstName.trim()) newErrors.firstName = 'First name is required';
    if (!formData.lastName.trim()) newErrors.lastName = 'Last name is required';

    const phoneRes = validateAndNormalizeMobileNumber(formData.phone, { required: Boolean(formData.phone.trim()) });
    if (!phoneRes.valid) {
      newErrors.phone = phoneRes.error;
    }

    setErrors(newErrors);
    return { valid: Object.keys(newErrors).length === 0, normalizedPhone: phoneRes.e164 || '' };
  };

  const handleSave = async () => {
    const check = validate();
    if (!check.valid) return;

    setIsSaving(true);
    try {
      const normalizedEmail = normalizeEmailAddress(user?.email || profile?.email || '');
      const updates = {
        id: user.id,
        ...(normalizedEmail ? { email: normalizedEmail } : {}),
        first_name: formData.firstName.trim(),
        last_name: formData.lastName.trim(),
        phone: check.normalizedPhone || null,
        updated_at: new Date().toISOString(),
      };

      // Idempotent upsert keyed strictly on authenticated user ID (never duplicates profile rows or touches privileged columns)
      const { error: dbError } = await supabase
        .from('profiles')
        .upsert(updates, { onConflict: 'id' });

      if (dbError) {
        const { error: fallbackUpdateErr } = await supabase
          .from('profiles')
          .update({
            first_name: updates.first_name,
            last_name: updates.last_name,
            phone: updates.phone,
            updated_at: updates.updated_at,
          })
          .eq('id', user.id);
        if (fallbackUpdateErr) throw fallbackUpdateErr;
      }

      const { error: authError } = await supabase.auth.updateUser({
        data: {
          first_name: updates.first_name,
          last_name: updates.last_name,
          full_name: `${updates.first_name} ${updates.last_name}`.trim(),
          phone: check.normalizedPhone || '',
        },
      });

      if (authError) throw authError;

      setFormData((prev) => ({ ...prev, phone: check.normalizedPhone || '' }));
      onProfileUpdate?.('Profile updated successfully.');
      setIsEditing(false);
    } catch (error) {
      console.error('Error saving profile:', error);
      setErrors({ general: error.message || "We couldn't update your profile. Please try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const inputClasses = `w-full px-4 py-2.5 bg-ticket-white border rounded-xl text-sm font-medium text-ticket-charcoal outline-none transition-all duration-300 ${
    isEditing
      ? 'border-ticket-beige focus:border-ticket-gold focus:ring-1 focus:ring-ticket-gold/30'
      : 'border-transparent bg-transparent px-0 cursor-default pointer-events-none'
  }`;

  return (
    <div className="bg-ticket-white border border-ticket-beige rounded-2xl p-6 shadow-sm overflow-visible relative">
      <div className="flex items-center justify-between mb-6">
        <h3 className="font-playfair text-xl text-ticket-charcoal font-semibold tracking-wide">
          Personal Information
        </h3>

        <AnimatePresence mode="wait">
          {!isEditing ? (
            <motion.button
              key="edit"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              onClick={() => setIsEditing(true)}
              className="flex items-center gap-2 text-sm font-medium text-ticket-charcoal/60 hover:text-ticket-burgundy transition-colors cursor-pointer"
            >
              <Edit2 size={16} />
              Edit Profile
            </motion.button>
          ) : (
            <motion.div
              key="actions"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="flex items-center gap-3"
            >
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="text-xs font-medium text-ticket-charcoal/60 hover:text-ticket-charcoal px-3 py-1.5 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-1.5 text-xs font-medium bg-ticket-charcoal text-ticket-white px-4 py-1.5 rounded-full hover:bg-ticket-charcoal/90 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Check size={14} />
                )}
                Save Changes
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {errors.general && (
        <p className="mb-4 text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">
          {errors.general}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
        <div>
          <label className="block text-xs uppercase tracking-wider text-ticket-charcoal/40 font-semibold mb-1">
            First Name
          </label>
          <input
            type="text"
            value={formData.firstName}
            onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
            className={`${inputClasses} ${errors.firstName ? 'border-red-300' : ''}`}
            placeholder="First Name"
          />
          {errors.firstName && <p className="text-red-500 text-xs mt-1">{errors.firstName}</p>}
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wider text-ticket-charcoal/40 font-semibold mb-1">
            Last Name
          </label>
          <input
            type="text"
            value={formData.lastName}
            onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
            className={`${inputClasses} ${errors.lastName ? 'border-red-300' : ''}`}
            placeholder="Last Name"
          />
          {errors.lastName && <p className="text-red-500 text-xs mt-1">{errors.lastName}</p>}
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wider text-ticket-charcoal/40 font-semibold mb-1">
            Email Address
          </label>
          <input
            type="email"
            value={user?.email || ''}
            readOnly
            className="w-full px-4 py-2.5 bg-transparent border-transparent text-sm font-medium text-ticket-charcoal/70 outline-none cursor-default px-0 pointer-events-none"
          />
          {isEditing && (
            <p className="text-[10px] text-ticket-charcoal/40 mt-1">Email cannot be changed here directly.</p>
          )}
        </div>

        <div>
          <PhoneNumberInput
            id="profile-phone-input"
            label="Phone Number"
            value={formData.phone}
            onChange={(val) => {
              setFormData((prev) => ({ ...prev, phone: val }));
              if (errors.phone) setErrors((prev) => ({ ...prev, phone: '' }));
            }}
            readOnly={!isEditing}
            required={false}
            error={errors.phone}
          />
        </div>
      </div>
    </div>
  );
};

export default PersonalInformation;
