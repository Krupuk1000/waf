"use client";

import React, { useState } from "react";
import { Alert, Form, Input, Modal } from "antd";

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ChangePasswordModal({
  open,
  onClose,
}: ChangePasswordModalProps) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      if (values.newPassword !== values.confirmPassword) {
        setFeedback({
          type: "error",
          text: "Konfirmasi kata sandi baru tidak cocok",
        });
        return;
      }
      setSaving(true);
      setFeedback(null);
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json?.error || "Gagal mengganti kata sandi",
        });
        return;
      }
      form.resetFields();
      setFeedback({
        type: "success",
        text: "Kata sandi berhasil diperbarui.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      style={{ top: 20 }}
      onCancel={() => {
        setFeedback(null);
        form.resetFields();
        onClose();
      }}
      onOk={handleOk}
      okText="Simpan Kata Sandi"
      cancelText="Tutup"
      confirmLoading={saving}
      title="Ganti Kata Sandi Akun"
    >
      {feedback && (
        <Alert
          type={feedback.type}
          showIcon
          message={feedback.text}
          style={{ marginBottom: 16 }}
        />
      )}
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item
          label="Kata Sandi Saat Ini"
          name="currentPassword"
          rules={[{ required: true, message: "Wajib diisi" }]}
        >
          <Input.Password />
        </Form.Item>
        <Form.Item
          label="Kata Sandi Baru (Min. 10 Karakter)"
          name="newPassword"
          rules={[
            { required: true, message: "Wajib diisi" },
            { min: 10, message: "Minimal 10 karakter (kombinasi huruf besar, kecil, angka/simbol)" },
          ]}
        >
          <Input.Password />
        </Form.Item>
        <Form.Item
          label="Konfirmasi Kata Sandi Baru"
          name="confirmPassword"
          rules={[{ required: true, message: "Wajib diisi" }]}
        >
          <Input.Password />
        </Form.Item>
      </Form>
    </Modal>
  );
}
