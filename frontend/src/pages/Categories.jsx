import { useState, useEffect } from 'react';
import { ImportButton } from '../components/ImportModal';
import { Plus, Edit2, Trash2, Search, X } from 'lucide-react';
import api from '../services/api';
import toast from 'react-hot-toast';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Textarea from '../components/ui/Textarea';
import Modal from '../components/ui/Modal';
import Card from '../components/ui/Card';
import { ScrollX, ConfirmDialog } from '../components/ui';

const Categories = () => {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [categoryToDelete, setCategoryToDelete] = useState(null);
  const [errors, setErrors] = useState({});
  const [formData, setFormData] = useState({
    name: '',
    value: '',
    type: 'other',
    description: '',
    isActive: true,
  });

  const typeOptions = [
    { value: 'finished_good', label: 'Finished Good' },
    { value: 'raw_material', label: 'Raw Material' },
    { value: 'work_in_progress', label: 'Work in Progress' },
    { value: 'other', label: 'Other' },
  ];

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      setLoading(true);
      const response = await api.get('/categories');
      setCategories(response.data.data);
    } catch (error) {
      toast.error('Failed to fetch categories');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Field-level validation
    const newErrors = {};
    if (!formData.name.trim()) {
      newErrors.name = 'Name is required';
    } else {
      // Check for duplicate name (warning only)
      const duplicateName = categories.find(
        c => c.name.toLowerCase() === formData.name.trim().toLowerCase() &&
             c._id !== editingCategory?._id
      );
      if (duplicateName) {
        newErrors.name = 'A category with this name already exists';
      }
    }

    if (editingCategory) {
      // the key cannot be changed here, and older ones may not follow the rule below
    } else if (!formData.value.trim()) {
      newErrors.value = 'Value is required';
    } else if (!/^[a-z0-9_]+$/.test(formData.value)) {
      newErrors.value = 'Only lowercase letters, numbers, and underscores allowed';
    } else if (formData.value.length > 50) {
      newErrors.value = 'Value cannot exceed 50 characters';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      // Only block on actual errors, not duplicate name warning
      if (newErrors.value || (newErrors.name && newErrors.name !== 'A category with this name already exists')) {
        return;
      }
    }

    try {
      if (editingCategory) {
        await api.put(`/categories/${editingCategory._id}`, formData);
        toast.success('Category updated successfully');
      } else {
        await api.post('/categories', formData);
        toast.success('Category created successfully');
      }

      fetchCategories();
      handleCloseModal();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save category');
      console.error(error);
    }
  };

  const handleEdit = (category) => {
    setEditingCategory(category);
    setFormData({
      name: category.name,
      value: category.value,
      type: category.type || 'other',
      description: category.description || '',
      isActive: category.isActive,
    });
    setShowModal(true);
  };

  const handleDeleteConfirm = async () => {
    if (!categoryToDelete) return;

    try {
      await api.delete(`/categories/${categoryToDelete._id}`);
      toast.success('Category deleted successfully');
      fetchCategories();
      setCategoryToDelete(null);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete category');
      console.error(error);
    }
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingCategory(null);
    setErrors({});
    setFormData({
      name: '',
      value: '',
      type: 'other',
      description: '',
      isActive: true,
    });
  };

  const handleNameChange = (e) => {
    const name = e.target.value;
    const value = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    setFormData({
      ...formData,
      name,
      // renaming keeps the value: products are linked to the category by it
      value: editingCategory ? formData.value : value,
    });
  };

  const filteredCategories = categories.filter((category) => {
    const search = searchTerm.trim().toLowerCase();
    if (!search) return true;
    return (
      category.name.toLowerCase().includes(search) ||
      category.value.toLowerCase().includes(search) ||
      category.description?.toLowerCase().includes(search)
    );
  });

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-secondary truncate">Product Categories</h1>
          <p className="text-secondary-500 mt-1">Manage product categories for your inventory</p>
        </div>
        <div className="flex flex-wrap gap-3 flex-shrink-0">
          <ImportButton module="categories" onImported={fetchCategories} />
          <Button onClick={() => setShowModal(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Add Category
          </Button>
        </div>
      </div>

      {/* Search */}
      <Card>
        <Card.Content>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-secondary-400 w-5 h-5" />
            <input
              type="text"
              placeholder="Search categories..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-secondary-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
        </Card.Content>
      </Card>

      {/* Categories List */}
      <Card>
        <Card.Content>
          {filteredCategories.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-secondary-500">No categories found</p>
            </div>
          ) : (
            <ScrollX>
              <table className="w-full min-w-[720px] divide-y divide-secondary-200">
                <thead className="bg-secondary-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-secondary-500 uppercase tracking-wider">
                      Name
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-secondary-500 uppercase tracking-wider max-w-[200px]">
                      Value
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-secondary-500 uppercase tracking-wider">
                      Type
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-secondary-500 uppercase tracking-wider">
                      Description
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-secondary-500 uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-secondary-500 uppercase tracking-wider sticky right-0 bg-secondary-50">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-secondary-200">
                  {filteredCategories.map((category) => (
                    <tr key={category._id} className="hover:bg-secondary-50 group">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-primary-900">
                          {category.name}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap max-w-[200px]">
                        <div className="text-sm text-secondary-600 truncate" title={category.value}>
                          {category.value}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-blue-100 text-blue-800">
                          {typeOptions.find(opt => opt.value === category.type)?.label || category.type}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm text-secondary-600 max-w-xs truncate">
                          {category.description || '-'}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span
                          className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                            category.isActive
                              ? 'bg-green-100 text-green-800'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {category.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium sticky right-0 bg-white group-hover:bg-secondary-50">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => handleEdit(category)}
                            className="p-2.5 rounded-lg text-primary-600 hover:text-primary-900 hover:bg-primary-50 transition-colors"
                            title="Edit"
                          >
                            <Edit2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => setCategoryToDelete(category)}
                            className="p-2.5 rounded-lg text-red-600 hover:text-red-900 hover:bg-red-50 transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollX>
          )}
        </Card.Content>
      </Card>

      {/* Add/Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={handleCloseModal}
        title={editingCategory ? 'Edit Category' : 'Add New Category'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Category Name"
            value={formData.name}
            onChange={(e) => {
              handleNameChange(e);
              if (errors.name) setErrors({ ...errors, name: '' });
            }}
            placeholder="Category name"
            required
            error={errors.name}
          />

          <Input
            label={editingCategory ? "Category Value" : "Category Value (Auto-generated)"}
            value={formData.value}
            onChange={(e) => {
              setFormData({ ...formData, value: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') });
              if (errors.value) setErrors({ ...errors, value: '' });
            }}
            placeholder="e.g., category_name"
            required
            disabled={!!editingCategory}
            maxLength={50}
            error={errors.value}
            helperText={editingCategory
              ? "Value cannot be changed after creation"
              : "Lowercase letters, numbers, and underscores only (max 50 chars)"}
          />

          <Select
            label="Product Type"
            value={formData.type}
            onChange={(e) => setFormData({ ...formData, type: e.target.value })}
            options={typeOptions}
          />

          <Textarea
            label="Description"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            placeholder="Optional description"
            rows={3}
          />

          <div className="flex items-center">
            <input
              type="checkbox"
              id="isActive"
              checked={formData.isActive}
              onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
              className="w-4 h-4 text-primary-600 border-secondary-300 rounded focus:ring-primary-500"
            />
            <label htmlFor="isActive" className="ml-2 text-sm text-secondary-700">
              Active
            </label>
          </div>

          <div className="flex justify-end gap-3 mt-6">
            <Button type="button" variant="secondary" onClick={handleCloseModal}>
              Cancel
            </Button>
            <Button type="submit">
              {editingCategory ? 'Update' : 'Create'} Category
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(categoryToDelete)}
        onClose={() => setCategoryToDelete(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Category"
        confirmText="Delete"
      >
        <p className="text-sm text-secondary-600">Are you sure you want to delete this category?</p>
        <p className="mt-3 font-medium text-secondary break-words">{categoryToDelete?.name}</p>
        <p className="text-sm text-secondary-500 font-mono">{categoryToDelete?.value}</p>
      </ConfirmDialog>
    </div>
  );
};

export default Categories;
